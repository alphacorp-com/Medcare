import { NextResponse } from "next/server";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { isRecord } from "@/lib/transport/referral";
import { parseTripCancel, parseTripReturn } from "@/lib/transport/ambulance";
import { UUID_RE, refuse, transportGate } from "@/lib/transport/route";

// PATCH /api/v1/ambulances/trips/:tripId
//   { action: "return", odometerEnd, returnedAt? } — closes an open trip (create right: the
//     crew that left records its return).
//   { action: "cancel", reason } — cancels a trip entered by mistake (update right). A trip is
//     never edited nor deleted: it stays listed, struck out.
export async function PATCH(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const body = await request.json().catch(() => null);
    const action = isRecord(body) ? body.action : null;
    if (action !== "return" && action !== "cancel") return refuse("invalid_action");
    const gate = await transportGate(action === "return" ? "create" : "update");
    if (!gate.ok) return gate.response;
    const { tripId } = await params;
    if (!UUID_RE.test(tripId)) return refuse("trip_not_found", 404);

    const trip = await prisma.ambulanceTrip.findFirst({ where: { id: tripId, tenantId: gate.tenantId }, select: { departedAt: true, odometerStart: true } });
    if (!trip) return refuse("trip_not_found", 404);

    let payload: Record<string, unknown>;
    if (action === "return") {
      const parsed = parseTripReturn(body, trip);
      if (!parsed.ok) return refuse(parsed.error);
      const closed = await prisma.ambulanceTrip.updateMany({
        where: { id: tripId, tenantId: gate.tenantId, returnedAt: null, cancelledAt: null },
        data: { ...parsed.value, closedById: gate.userId },
      });
      if (closed.count === 0) return refuse("trip_closed", 409);
      payload = { odometerEnd: parsed.value.odometerEnd, distance: parsed.value.odometerEnd - trip.odometerStart };
    } else {
      const parsed = parseTripCancel(body);
      if (!parsed.ok) return refuse(parsed.error);
      const cancelled = await prisma.ambulanceTrip.updateMany({
        where: { id: tripId, tenantId: gate.tenantId, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelledById: gate.userId, cancelReason: parsed.value.reason },
      });
      if (cancelled.count === 0) return refuse("already_cancelled", 409);
      payload = { reason: parsed.value.reason };
    }

    await recordAuditEvent({
      tenantId: gate.tenantId,
      actorId: gate.userId,
      actorType: "tenant_user",
      action: action === "return" ? "ambulance_trip.return" : "ambulance_trip.cancel",
      resourceType: "ambulance_trip",
      resourceId: tripId,
      payload,
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/ambulances/trips/:tripId]", error);
    return NextResponse.json({ error: "Failed to update the trip", success: false }, { status: 500 });
  }
}
