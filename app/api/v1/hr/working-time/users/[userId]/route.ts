import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { adjustRefusal, canViewCounter, parseMonth } from "@/lib/hr/working-time";
import { buildCounters, loadRules, periodOf, timeViewerOf, todayDay } from "@/lib/hr/working-time-service";

// ── GET /api/v1/hr/working-time/users/:userId?month=YYYY-MM ─────────────────
// One person's weeks of the month, counter and movements: one's own, or anyone's with
// MODULE_HR read. A counter one may not see answers like one that does not exist.
export async function GET(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId } = guard.access;
    const viewer = timeViewerOf(guard.access);
    const { userId } = await params;
    if (!UUID_RE.test(userId) || !canViewCounter(viewer, userId)) return leaveError("not_found", 404);
    const month = parseMonth(new URL(request.url).searchParams.get("month"));
    if (!month) return leaveError("invalid_month", 400);
    const user = await prisma.tenantUser.findFirst({ where: { id: userId, tenantId }, select: { id: true } });
    if (!user) return leaveError("not_found", 404);
    const rules = await loadRules(tenantId);
    if (!rules) return leaveError("not_configured", 409);
    const counters = await buildCounters(tenantId, rules, month, todayDay(), userId);
    if (!counters?.[0]) return leaveError("not_found", 404);
    return NextResponse.json({ success: true, data: { period: periodOf(month), counter: counters[0], canAdjust: adjustRefusal(viewer, userId) === null } });
  } catch (error) {
    console.error("[GET /api/v1/hr/working-time/users/:userId]", error);
    return leaveError("server_error", 500);
  }
}
