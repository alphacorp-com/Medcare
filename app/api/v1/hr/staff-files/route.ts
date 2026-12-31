import { NextResponse } from "next/server";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { listStaffFiles } from "@/lib/hr/staff-file-service";

// ── GET /api/v1/hr/staff-files ──────────────────────────────────────────────
// Everyone still in the facility, with the contract in force and the dates coming up
// (docs/adr/0021). MODULE_HR read.
export async function GET() {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    if (!guard.access.viewer.canRead) return leaveError("forbidden", 403);
    return NextResponse.json({ success: true, data: await listStaffFiles(guard.access.tenantId) });
  } catch (error) {
    console.error("[GET /api/v1/hr/staff-files]", error);
    return leaveError("server_error", 500);
  }
}
