import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";
import { logisticsGuard } from "@/lib/logistics/guard";
import { parseDepotRole } from "@/lib/logistics/input";

// ── PATCH /api/v1/logistics/depots/:id ──────────────────────────────────────
// Body: { isCentral?, isTracked? }. A facility has at most one central store: naming a new one
// takes the role from the previous one, in the same transaction.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const { tenantId } = guard;
    const { id } = await params;

    const depot = await prisma.storageLocation.findFirst({ where: { id, tenantId, isActive: true } });
    if (!depot) return NextResponse.json({ error: "Depot not found", success: false }, { status: 404 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body", success: false }, { status: 400 });
    const parsed = parseDepotRole(body as Record<string, unknown>, depot);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, code: parsed.error, success: false }, { status: 400 });

    const data = await prisma.$transaction(async (tx) => {
      if (parsed.value.isCentral) {
        await tx.storageLocation.updateMany({ where: { tenantId, isCentral: true, id: { not: depot.id } }, data: { isCentral: false } });
      }
      return tx.storageLocation.update({
        where: { id: depot.id },
        data: parsed.value,
        select: { id: true, code: true, name: true, isCentral: true, isTracked: true },
      });
    });

    await recordAuditEvent({
      tenantId,
      actorId: guard.userId,
      actorType: "tenant_user",
      action: "logistics.depot_role_update",
      resourceType: "storage_location",
      resourceId: depot.id,
      payload: { name: depot.name, ...parsed.value },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ data, success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/logistics/depots/[id]]", error);
    return NextResponse.json({ error: "Failed to update depot", success: false }, { status: 500 });
  }
}
