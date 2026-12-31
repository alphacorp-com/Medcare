import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { REFERRAL_DIRECTIONS, type ReferralDirection } from "@/lib/transport/referral";
import { refuse, transportGate } from "@/lib/transport/route";

const LIST_LIMIT = 100;

// GET /api/v1/referrals?direction=incoming|outgoing — the referral register, most recent first.
export async function GET(request: Request) {
  try {
    const gate = await transportGate("read");
    if (!gate.ok) return gate.response;
    const direction = new URL(request.url).searchParams.get("direction");
    if (direction !== null && !(REFERRAL_DIRECTIONS as readonly string[]).includes(direction)) return refuse("invalid_direction");
    const referrals = await prisma.patientReferral.findMany({
      where: { tenantId: gate.tenantId, ...(direction ? { direction: direction as ReferralDirection } : {}) },
      orderBy: { referredAt: "desc" },
      take: LIST_LIMIT,
      include: {
        stay: { select: { id: true, stayNumber: true, patient: { select: { id: true, firstName: true, lastName: true, ipp: true } } } },
        trips: { where: { cancelledAt: null }, select: { id: true } },
      },
    });
    return NextResponse.json({ data: referrals, success: true });
  } catch (error) {
    console.error("[GET /api/v1/referrals]", error);
    return NextResponse.json({ error: "Failed to list referrals", success: false }, { status: 500 });
  }
}
