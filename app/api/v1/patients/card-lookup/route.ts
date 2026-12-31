import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { parseCardScan } from "@/lib/patients/card";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";

// A reception desk scans a few cards a minute; far above that, someone is trying numbers.
const LOOKUPS_PER_MINUTE = 60;

// ── POST /api/v1/patients/card-lookup ── the patient a scanned card belongs to
// Body: { code } — the text of the card's QR code, or a patient number typed by hand.
// Returns the patient's id only: the page then loads the record through its own routes and
// rights. POST so that the number is not written in URLs and server logs.
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return NextResponse.json({ error: "A facility account is required" }, { status: 403 });

    if (!checkRateLimit(`patient-card-lookup:${session.user.id}`, LOOKUPS_PER_MINUTE, 60_000).allowed) {
      return NextResponse.json({ error: "too_many_lookups", code: "too_many_lookups" }, { status: 429 });
    }

    const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
    const ipp = parseCardScan(body?.code);
    if (!ipp) return NextResponse.json({ error: "card_unreadable", code: "card_unreadable" }, { status: 400 });

    // Exact number, in the caller's facility only: a card from another facility is unknown here.
    const patient = await prisma.patient.findUnique({ where: { tenantId_ipp: { tenantId, ipp } }, select: { id: true } });
    if (!patient) return NextResponse.json({ error: "card_unknown", code: "card_unknown" }, { status: 404 });

    return NextResponse.json({ data: { id: patient.id }, success: true });
  } catch (error) {
    console.error("[POST /api/v1/patients/card-lookup]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
