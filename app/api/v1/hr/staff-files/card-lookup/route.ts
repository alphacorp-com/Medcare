import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { parseStaffCardScan } from "@/lib/hr/staff-card";
import { canViewFile } from "@/lib/hr/staff-file";
import { fileViewerOf } from "@/lib/hr/staff-file-service";
import { checkRateLimit } from "@/lib/rate-limit";

// Far above what a person scans by hand, someone is trying identifiers.
const LOOKUPS_PER_MINUTE = 60;

// ── POST /api/v1/hr/staff-files/card-lookup ── the staff file a scanned card belongs to
// Body: { code } — the text of the card's QR code (docs/adr/0023). Returns the identifier
// only, and only for a file the caller may see: the file then loads through its own route.
// A card of another facility, or of a file one may not see, is answered like an unknown card.
export async function POST(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, userId } = guard.access;
    if (!checkRateLimit(`staff-card-lookup:${userId}`, LOOKUPS_PER_MINUTE, 60_000).allowed) return leaveError("too_many_lookups", 429);

    const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
    const staffMemberId = parseStaffCardScan(body?.code);
    if (!staffMemberId) return leaveError("card_unreadable", 400);
    if (!canViewFile(fileViewerOf(guard.access), staffMemberId)) return leaveError("card_unknown", 404);
    const staff = await prisma.staffMember.findFirst({ where: { id: staffMemberId, tenantId }, select: { id: true } });
    if (!staff) return leaveError("card_unknown", 404);
    return NextResponse.json({ success: true, data: { id: staff.id } });
  } catch (error) {
    console.error("[POST /api/v1/hr/staff-files/card-lookup]", error);
    return leaveError("server_error", 500);
  }
}
