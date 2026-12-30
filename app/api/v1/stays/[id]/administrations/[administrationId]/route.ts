import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { parseVoid } from "@/lib/nursing/administration";

const refuse = (code: string, status = 400) => NextResponse.json({ error: code, code, success: false }, { status });

// PATCH /api/v1/stays/:id/administrations/:administrationId — voids a wrong entry.
// Body: { reason }. An entry is never edited nor deleted: it stays in the record, struck out,
// with who voided it and why. Allowed after the stay is over (a mistake can be found later).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; administrationId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "update");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: stayId, administrationId } = await params;

    const parsed = parseVoid(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error);

    const existing = await prisma.medicationAdministration.findFirst({ where: { id: administrationId, tenantId, stayId }, select: { id: true, voidedAt: true } });
    if (!existing) return refuse("administration_not_found", 404);
    // Conditional on not being voided yet: two requests cannot both void it.
    const voided = await prisma.medicationAdministration.updateMany({
      where: { id: administrationId, tenantId, stayId, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: session.user.id, voidReason: parsed.value.reason },
    });
    if (voided.count === 0) return refuse("already_voided", 409);

    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "nursing.administration_void",
      resourceType: "medication_administration",
      resourceId: administrationId,
      payload: { stayId, reason: parsed.value.reason },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: await prisma.medicationAdministration.findUnique({ where: { id: administrationId } }), success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/stays/:id/administrations/:administrationId]", error);
    return NextResponse.json({ error: "Failed to void the administration", success: false }, { status: 500 });
  }
}
