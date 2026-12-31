import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireTenantAdmin } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { parseTemplate, storedFields } from "@/lib/records/specialty-forms";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400, field?: string) => NextResponse.json({ error: code, code, field, success: false }, { status });

// PATCH /api/v1/settings/specialty-forms/:id — replaces a template (administrator only): same
// body as the creation, plus isActive. Forms already filled keep the fields they were filled
// with. A template is never deleted: it is deactivated.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    const permCheck = requireTenantAdmin(session);
    if (!permCheck.ok || !session?.user) return NextResponse.json({ error: permCheck.ok ? "Unauthorized" : permCheck.error }, { status: permCheck.ok ? 401 : permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id } = await params;
    if (!UUID_RE.test(id)) return refuse("template_not_found", 404);

    const existing = await prisma.specialtyFormTemplate.findFirst({ where: { id, tenantId }, select: { fields: true } });
    if (!existing) return refuse("template_not_found", 404);
    // Only the ids this template already has are kept; every other field gets a fresh one.
    const parsed = parseTemplate(await request.json().catch(() => null), new Set(storedFields(existing.fields).map((field) => field.id)));
    if (!parsed.ok) return refuse(parsed.error, 400, parsed.field);
    if (parsed.value.departmentId && !(await prisma.department.findFirst({ where: { id: parsed.value.departmentId, tenantId }, select: { id: true } }))) return refuse("invalid_department");

    try {
      const updated = await prisma.specialtyFormTemplate.updateMany({
        where: { id, tenantId },
        data: { ...parsed.value, fields: parsed.value.fields as unknown as Prisma.InputJsonValue },
      });
      if (updated.count === 0) return refuse("template_not_found", 404);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse("name_taken", 409);
      throw error;
    }
    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "specialty_form.template_update",
      resourceType: "specialty_form_template",
      resourceId: id,
      payload: { name: parsed.value.name, fieldCount: parsed.value.fields.length, isActive: parsed.value.isActive },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/settings/specialty-forms/:id]", error);
    return NextResponse.json({ error: "Failed to update the form template", success: false }, { status: 500 });
  }
}
