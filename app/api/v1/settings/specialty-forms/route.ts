import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission, requireTenantAdmin } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { parseTemplate, storedFields } from "@/lib/records/specialty-forms";

const refuse = (code: string, status = 400, field?: string) => NextResponse.json({ error: code, code, field, success: false }, { status });
const SELECT = { id: true, name: true, departmentId: true, fields: true, isActive: true, updatedAt: true } as const;

// GET /api/v1/settings/specialty-forms[?all=true] — the facility's form templates. Anyone who
// reads patient files gets the active ones (to fill a form); only the administrator may also
// list the inactive ones.
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const all = new URL(request.url).searchParams.get("all") === "true" && requireTenantAdmin(session).ok;

    const [templates, departments] = await Promise.all([
      prisma.specialtyFormTemplate.findMany({ where: { tenantId, ...(all ? {} : { isActive: true }) }, orderBy: { name: "asc" }, select: SELECT }),
      prisma.department.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);
    const departmentNames = new Map(departments.map((d) => [d.id, d.name]));
    return NextResponse.json({
      data: templates.map((t) => ({ ...t, fields: storedFields(t.fields), departmentName: t.departmentId ? departmentNames.get(t.departmentId) ?? null : null })),
      success: true,
    });
  } catch (error) {
    console.error("[GET /api/v1/settings/specialty-forms]", error);
    return NextResponse.json({ error: "Failed to list the form templates", success: false }, { status: 500 });
  }
}

// POST /api/v1/settings/specialty-forms — creates a template (administrator only).
// Body: { name, departmentId?, fields: [{ label, type, required?, unit?, min?, max?, options? }] }
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const permCheck = requireTenantAdmin(session);
    if (!permCheck.ok || !session?.user) return NextResponse.json({ error: permCheck.ok ? "Unauthorized" : permCheck.error }, { status: permCheck.ok ? 401 : permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);

    const parsed = parseTemplate(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error, 400, parsed.field);
    if (parsed.value.departmentId && !(await prisma.department.findFirst({ where: { id: parsed.value.departmentId, tenantId }, select: { id: true } }))) return refuse("invalid_department");

    try {
      const created = await prisma.specialtyFormTemplate.create({
        data: { ...parsed.value, fields: parsed.value.fields as unknown as Prisma.InputJsonValue, tenantId, createdById: session.user.id },
        select: SELECT,
      });
      await recordAuditEvent({
        tenantId,
        actorId: session.user.id,
        actorType: "tenant_user",
        action: "specialty_form.template_create",
        resourceType: "specialty_form_template",
        resourceId: created.id,
        payload: { name: created.name, fieldCount: parsed.value.fields.length },
        ...extractRequestMeta(request.headers),
      });
      return NextResponse.json({ data: created, success: true }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse("name_taken", 409);
      throw error;
    }
  } catch (error) {
    console.error("[POST /api/v1/settings/specialty-forms]", error);
    return NextResponse.json({ error: "Failed to create the form template", success: false }, { status: 500 });
  }
}
