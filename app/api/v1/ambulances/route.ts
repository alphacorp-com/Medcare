import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { parseAmbulance } from "@/lib/transport/ambulance";
import { refuse, transportGate } from "@/lib/transport/route";

// GET /api/v1/ambulances — the facility's ambulances with their current state, the trip they
// are out on (if any) and their last status changes.
export async function GET() {
  try {
    const gate = await transportGate("read");
    if (!gate.ok) return gate.response;
    const ambulances = await prisma.ambulance.findMany({
      where: { tenantId: gate.tenantId },
      orderBy: { label: "asc" },
      include: {
        trips: { where: { returnedAt: null, cancelledAt: null }, select: { id: true, destination: true, departedAt: true }, take: 1 },
        statusChanges: { orderBy: { changedAt: "desc" }, take: 5, select: { id: true, status: true, note: true, changedAt: true } },
      },
    });
    return NextResponse.json({
      data: ambulances.map(({ trips, ...ambulance }) => ({ ...ambulance, openTrip: trips[0] ?? null })),
      success: true,
    });
  } catch (error) {
    console.error("[GET /api/v1/ambulances]", error);
    return NextResponse.json({ error: "Failed to list ambulances", success: false }, { status: 500 });
  }
}

// POST /api/v1/ambulances — registers a vehicle (administrator). Body: { plate, label }.
export async function POST(request: Request) {
  try {
    const gate = await transportGate("admin");
    if (!gate.ok) return gate.response;
    const parsed = parseAmbulance(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error);

    const ambulance = await prisma.ambulance.create({
      data: {
        ...parsed.value,
        tenantId: gate.tenantId,
        // The first dated state: the fleet exists, in service, from now on.
        statusChanges: { create: { tenantId: gate.tenantId, status: "in_service", changedById: gate.userId } },
      },
    });
    await recordAuditEvent({
      tenantId: gate.tenantId,
      actorId: gate.userId,
      actorType: "tenant_user",
      action: "ambulance.create",
      resourceType: "ambulance",
      resourceId: ambulance.id,
      payload: { ...parsed.value },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: ambulance, success: true }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse("plate_taken", 409);
    console.error("[POST /api/v1/ambulances]", error);
    return NextResponse.json({ error: "Failed to register the ambulance", success: false }, { status: 500 });
  }
}
