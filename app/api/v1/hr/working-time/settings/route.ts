import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { minuteToClock, parseRules, toDay } from "@/lib/hr/working-time";
import { auditWorkingTime, loadRules } from "@/lib/hr/working-time-service";

// ── GET /api/v1/hr/working-time/settings ────────────────────────────────────
// The facility's counting rules (null until an administrator sets them) and its public
// holidays. Readable by every member: they explain the figures each one sees.
export async function GET() {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, isAdmin } = guard.access;
    const [rules, holidays] = await Promise.all([
      loadRules(tenantId),
      prisma.publicHoliday.findMany({ where: { tenantId }, orderBy: { date: "desc" }, select: { id: true, date: true, name: true } }),
    ]);
    return NextResponse.json({
      success: true,
      data: {
        rules: rules && { weeklyHours: rules.weeklyMinutes / 60, nightStart: minuteToClock(rules.nightStartMinute), nightEnd: minuteToClock(rules.nightEndMinute), weekendDays: rules.weekendDays, counterStartDate: rules.counterStartDate },
        holidays: holidays.map((holiday) => ({ id: holiday.id, date: toDay(holiday.date), name: holiday.name })),
        canManage: isAdmin,
      },
    });
  } catch (error) {
    console.error("[GET /api/v1/hr/working-time/settings]", error);
    return leaveError("server_error", 500);
  }
}

// ── PUT /api/v1/hr/working-time/settings ────────────────────────────────────
// Administrators only. Hours are recounted from the planning with the rules in force:
// changing them changes every figure since the counter started, which the audit line records.
export async function PUT(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, userId, isAdmin } = guard.access;
    if (!isAdmin) return leaveError("forbidden", 403);
    const parsed = parseRules(await request.json().catch(() => null));
    if (!parsed.ok) return leaveError(parsed.error, 400);

    const before = await loadRules(tenantId);
    const data = { ...parsed.value, counterStartDate: new Date(`${parsed.value.counterStartDate}T00:00:00.000Z`), updatedById: userId };
    const saved = await prisma.workTimeSettings.upsert({ where: { tenantId }, create: { ...data, tenantId }, update: data, select: { id: true } });
    await auditWorkingTime(request, guard.access, "work_time_rules_saved", saved.id, { before, after: parsed.value });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PUT /api/v1/hr/working-time/settings]", error);
    return leaveError("server_error", 500);
  }
}
