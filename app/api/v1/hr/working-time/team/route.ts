import { NextResponse } from "next/server";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { parseMonth } from "@/lib/hr/working-time";
import { buildCounters, loadRules, periodOf, todayDay } from "@/lib/hr/working-time-service";

// ── GET /api/v1/hr/working-time/team?month=YYYY-MM ──────────────────────────
// Hours of the month and counter of everyone on the planning. MODULE_HR read.
export async function GET(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    if (!guard.access.viewer.canRead) return leaveError("forbidden", 403);
    const month = parseMonth(new URL(request.url).searchParams.get("month"));
    if (!month) return leaveError("invalid_month", 400);
    const rules = await loadRules(guard.access.tenantId);
    if (!rules) return leaveError("not_configured", 409);
    const counters = (await buildCounters(guard.access.tenantId, rules, month, todayDay())) ?? [];
    // The list carries the figures only; weeks and movements come with one person's detail.
    return NextResponse.json({ success: true, data: { period: periodOf(month), people: counters.map(({ weeks: _weeks, adjustments: _adjustments, ...row }) => row) } });
  } catch (error) {
    console.error("[GET /api/v1/hr/working-time/team]", error);
    return leaveError("server_error", 500);
  }
}
