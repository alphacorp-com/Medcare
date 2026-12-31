import { NextResponse } from "next/server";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { parseMonth } from "@/lib/hr/working-time";
import { buildCounters, loadRules, periodOf, timeViewerOf, todayDay } from "@/lib/hr/working-time-service";

// ── GET /api/v1/hr/working-time/me?month=YYYY-MM ────────────────────────────
// The signed-in person's own hours and counter, and what they may do on the page.
// `configured: false` until an administrator has set the facility's rules.
export async function GET(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, userId, isAdmin } = guard.access;
    const viewer = timeViewerOf(guard.access);
    const rights = { seeTeam: viewer.canRead, adjust: viewer.canUpdate, manageSettings: isAdmin };
    const month = parseMonth(new URL(request.url).searchParams.get("month"));
    if (!month) return leaveError("invalid_month", 400);
    const rules = await loadRules(tenantId);
    if (!rules) return NextResponse.json({ success: true, data: { configured: false, rights, period: null, counter: null } });
    const counters = await buildCounters(tenantId, rules, month, todayDay(), userId);
    return NextResponse.json({ success: true, data: { configured: true, rights, period: periodOf(month), counter: counters?.[0] ?? null } });
  } catch (error) {
    console.error("[GET /api/v1/hr/working-time/me]", error);
    return leaveError("server_error", 500);
  }
}
