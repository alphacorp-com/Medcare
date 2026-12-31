import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { parseStatusChange } from "@/lib/transport/ambulance";
import { UUID_RE, refuse, transportGate } from "@/lib/transport/route";

// PATCH /api/v1/ambulances/:id — changes the state of a vehicle. Body: { status, note? }.
// Every change is kept, dated: the days without a working ambulance are counted from them.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const gate = await transportGate("update");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    if (!UUID_RE.test(id)) return refuse("ambulance_not_found", 404);
    const body = await request.json().catch(() => null);

    const result = await prisma.$transaction(async (tx) => {
      // Serialises two changes of the same vehicle, so the stored state and the last dated row agree.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`ambulance:${id}`}))`);
      const ambulance = await tx.ambulance.findFirst({ where: { id, tenantId: gate.tenantId }, select: { status: true } });
      if (!ambulance) return { error: "ambulance_not_found", status: 404 } as const;
      const parsed = parseStatusChange(body, ambulance.status);
      if (!parsed.ok) return { error: parsed.error, status: parsed.error === "same_status" ? 409 : 400 } as const;
      await tx.ambulance.update({ where: { id }, data: { status: parsed.value.status } });
      await tx.ambulanceStatusChange.create({ data: { tenantId: gate.tenantId, ambulanceId: id, status: parsed.value.status, note: parsed.value.note, changedById: gate.userId } });
      return { change: { from: ambulance.status, to: parsed.value.status, note: parsed.value.note } } as const;
    });
    if (result.error !== undefined) return refuse(result.error, result.status);

    await recordAuditEvent({
      tenantId: gate.tenantId,
      actorId: gate.userId,
      actorType: "tenant_user",
      action: "ambulance.status_change",
      resourceType: "ambulance",
      resourceId: id,
      payload: result.change,
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/ambulances/:id]", error);
    return NextResponse.json({ error: "Failed to change the ambulance state", success: false }, { status: 500 });
  }
}
