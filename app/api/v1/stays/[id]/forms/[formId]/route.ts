import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { parseFormVoid } from "@/lib/records/specialty-forms";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400) => NextResponse.json({ error: code, code, success: false }, { status });

// PATCH /api/v1/stays/:id/forms/:formId — voids a filled form. Body: { reason }. A form is never
// edited nor deleted: it stays listed, struck out, with who voided it and why.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; formId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "update");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: stayId, formId } = await params;
    if (!UUID_RE.test(stayId) || !UUID_RE.test(formId)) return refuse("form_not_found", 404);

    const parsed = parseFormVoid(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error);

    const existing = await prisma.specialtyFormEntry.findFirst({ where: { id: formId, tenantId, stayId }, select: { id: true } });
    if (!existing) return refuse("form_not_found", 404);
    const voided = await prisma.specialtyFormEntry.updateMany({
      where: { id: formId, tenantId, stayId, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: session.user.id, voidReason: parsed.value.reason },
    });
    if (voided.count === 0) return refuse("already_voided", 409);

    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "specialty_form.entry_void",
      resourceType: "specialty_form_entry",
      resourceId: formId,
      payload: { stayId, reason: parsed.value.reason },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/stays/:id/forms/:formId]", error);
    return NextResponse.json({ error: "Failed to void the form", success: false }, { status: 500 });
  }
}
