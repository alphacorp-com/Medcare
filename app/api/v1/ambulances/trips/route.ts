import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { parseTripDeparture } from "@/lib/transport/ambulance";
import { refuse, transportGate } from "@/lib/transport/route";

const LIST_LIMIT = 100;

// GET /api/v1/ambulances/trips — the last trips, most recent first (cancelled ones included).
export async function GET() {
  try {
    const gate = await transportGate("read");
    if (!gate.ok) return gate.response;
    const trips = await prisma.ambulanceTrip.findMany({
      where: { tenantId: gate.tenantId },
      orderBy: { departedAt: "desc" },
      take: LIST_LIMIT,
      include: {
        ambulance: { select: { plate: true, label: true } },
        referral: { select: { id: true, facilityName: true, stay: { select: { id: true, stayNumber: true, patient: { select: { firstName: true, lastName: true } } } } } },
      },
    });
    const userIds = Array.from(new Set(trips.flatMap((trip) => [trip.recordedById, trip.cancelledById]).filter((id): id is string => Boolean(id))));
    const users = userIds.length ? await prisma.tenantUser.findMany({ where: { tenantId: gate.tenantId, id: { in: userIds } }, select: { id: true, fullName: true } }) : [];
    return NextResponse.json({ data: trips, userNames: Object.fromEntries(users.map((user) => [user.id, user.fullName])), success: true });
  } catch (error) {
    console.error("[GET /api/v1/ambulances/trips]", error);
    return NextResponse.json({ error: "Failed to list trips", success: false }, { status: 500 });
  }
}

// POST /api/v1/ambulances/trips — a departure. Body: { ambulanceId, purpose, origin, destination,
// driverName, attendantName?, departedAt?, odometerStart, referralId?, notes? }.
// The ambulance must be in service and not already out; a referral must be an outgoing one of
// this facility.
export async function POST(request: Request) {
  try {
    const gate = await transportGate("create");
    if (!gate.ok) return gate.response;
    const parsed = parseTripDeparture(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error);
    const input = parsed.value;

    const result = await prisma.$transaction(async (tx) => {
      // Two departures of the same vehicle at once: the second waits, then sees the first.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`ambulance:${input.ambulanceId}`}))`);
      const ambulance = await tx.ambulance.findFirst({ where: { id: input.ambulanceId, tenantId: gate.tenantId }, select: { status: true } });
      if (!ambulance) return { error: "invalid_ambulance", status: 400 } as const;
      if (ambulance.status !== "in_service") return { error: "ambulance_unavailable", status: 409 } as const;
      const open = await tx.ambulanceTrip.findFirst({ where: { tenantId: gate.tenantId, ambulanceId: input.ambulanceId, returnedAt: null, cancelledAt: null }, select: { id: true } });
      if (open) return { error: "ambulance_on_trip", status: 409 } as const;
      if (input.referralId) {
        const referral = await tx.patientReferral.findFirst({ where: { id: input.referralId, tenantId: gate.tenantId, direction: "outgoing" }, select: { id: true } });
        if (!referral) return { error: "invalid_referral", status: 400 } as const;
      }
      return { trip: await tx.ambulanceTrip.create({ data: { ...input, tenantId: gate.tenantId, recordedById: gate.userId } }) } as const;
    });
    if (result.error !== undefined) return refuse(result.error, result.status);

    await recordAuditEvent({
      tenantId: gate.tenantId,
      actorId: gate.userId,
      actorType: "tenant_user",
      action: "ambulance_trip.depart",
      resourceType: "ambulance_trip",
      resourceId: result.trip.id,
      payload: { ambulanceId: input.ambulanceId, purpose: input.purpose, destination: input.destination, referralId: input.referralId },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: result.trip, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/ambulances/trips]", error);
    return NextResponse.json({ error: "Failed to record the departure", success: false }, { status: 500 });
  }
}
