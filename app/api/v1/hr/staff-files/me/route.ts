import { NextResponse } from "next/server";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { fileViewerOf, loadStaffFile } from "@/lib/hr/staff-file-service";

// ── GET /api/v1/hr/staff-files/me ───────────────────────────────────────────
// The signed-in person's own file (null when their account is not linked to the staff
// register), and what they may do on the page.
export async function GET() {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const viewer = fileViewerOf(guard.access);
    const file = viewer.staffMemberId ? await loadStaffFile(guard.access.tenantId, viewer.staffMemberId, viewer) : null;
    return NextResponse.json({ success: true, data: { file, rights: { seeAll: viewer.canRead } } });
  } catch (error) {
    console.error("[GET /api/v1/hr/staff-files/me]", error);
    return leaveError("server_error", 500);
  }
}
