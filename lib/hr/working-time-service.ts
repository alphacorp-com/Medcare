import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import type { LeaveAccess } from "@/lib/hr/leave-access";
import { countLeaveDays, type DayCount } from "@/lib/hr/leave";
import {
  counterBalance, summarizeWeeks, toDay, totalOf, weeksOfMonth, type Adjustment, type AdjustmentKind, type Shift, type TimeViewer, type Totals,
  type WeekSummary, type WorkTimeRules,
} from "@/lib/hr/working-time";

// Working time (docs/adr/0022): database access shared by the routes under
// /api/v1/hr/working-time. Every query is filtered by the facility of the session.

export const timeViewerOf = (access: LeaveAccess): TimeViewer => ({ userId: access.userId, canRead: access.viewer.canRead, canUpdate: access.canUpdate });
export const todayDay = (): string => toDay(new Date());
const dayDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
const minuteOf = (time: Date): number => time.getUTCHours() * 60 + time.getUTCMinutes();

export async function loadRules(tenantId: string): Promise<WorkTimeRules | null> {
  const row = await prisma.workTimeSettings.findUnique({ where: { tenantId } });
  return row && {
    weeklyMinutes: row.weeklyMinutes, nightStartMinute: row.nightStartMinute, nightEndMinute: row.nightEndMinute, weekendDays: row.weekendDays,
    counterStartDate: toDay(row.counterStartDate),
  };
}

export interface AdjustmentRow {
  id: string;
  kind: AdjustmentKind;
  minutes: number;
  date: string;
  note: string | null;
  createdByName: string | null;
  cancelled: boolean;
  cancelledByName: string | null;
}

export interface CounterRow {
  userId: string;
  fullName: string;
  matricule: string | null;
  cadre: string | null;
  // Null: this account is not linked to the staff register.
  staffMemberId: string | null;
  weeklyMinutes: number;
  // True when the person has their own weekly time (part-time).
  ownWeeklyMinutes: boolean;
  totals: Totals;
  weeks: WeekSummary[];
  leaveDays: number;
  recoveryMinutes: number;
  paymentMinutes: number;
  // Since the counter started, whatever the month shown.
  balance: number;
  adjustments: AdjustmentRow[];
}

// The month's figures and the counter of everyone who has a shift or a movement since the
// counter started (or of `onlyUserId`). Hours are recounted from the planning each time:
// nothing is stored, so a corrected roster corrects the figures.
export async function buildCounters(tenantId: string, rules: WorkTimeRules, month: string, today: string, onlyUserId?: string): Promise<CounterRow[] | null> {
  const period = weeksOfMonth(month);
  if (!period) return null;
  const userFilter = onlyUserId ? { userId: onlyUserId } : {};
  const [schedules, adjustments, holidays] = await Promise.all([
    prisma.schedule.findMany({
      where: { tenantId, ...userFilter, date: { gte: dayDate(rules.counterStartDate), lte: dayDate(period.to > today ? period.to : today) } },
      select: { userId: true, date: true, shiftType: true, status: true, startTime: true, endTime: true },
    }),
    prisma.timeAdjustment.findMany({ where: { tenantId, ...userFilter }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
    prisma.publicHoliday.findMany({ where: { tenantId, date: { gte: dayDate(rules.counterStartDate) } }, select: { date: true } }),
  ]);
  const holidayDays = new Set(holidays.map((holiday) => toDay(holiday.date)));

  const userIds = [...new Set([...schedules.map((s) => s.userId), ...adjustments.map((a) => a.userId), ...(onlyUserId ? [onlyUserId] : [])])];
  if (userIds.length === 0) return [];
  const nameIds = [...new Set([...userIds, ...adjustments.flatMap((a) => [a.createdById, a.cancelledById]).filter((id): id is string => Boolean(id))])];
  const [users, staff, leaves] = await Promise.all([
    prisma.tenantUser.findMany({ where: { tenantId, id: { in: nameIds } }, select: { id: true, fullName: true } }),
    // The oldest line still in the facility, should an account be linked twice by mistake.
    prisma.staffMember.findMany({ where: { tenantId, tenantUserId: { in: userIds }, leftAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, tenantUserId: true, matricule: true, cadre: true, weeklyMinutes: true } }),
    prisma.leaveRequest.findMany({
      where: { tenantId, status: "approved", startDate: { lte: dayDate(period.to) }, endDate: { gte: dayDate(period.from) }, staffMember: { tenantUserId: { in: userIds } } },
      select: { startDate: true, endDate: true, dayCount: true, staffMember: { select: { tenantUserId: true } } },
    }),
  ]);
  const nameOf = new Map(users.map((user) => [user.id, user.fullName]));
  const staffOf = new Map<string, (typeof staff)[number]>();
  for (const member of staff) if (member.tenantUserId && !staffOf.has(member.tenantUserId)) staffOf.set(member.tenantUserId, member);

  const shiftsOf = new Map<string, Shift[]>();
  for (const schedule of schedules) {
    const list = shiftsOf.get(schedule.userId) ?? [];
    list.push({ date: toDay(schedule.date), shiftType: schedule.shiftType, status: schedule.status, startMinute: minuteOf(schedule.startTime), endMinute: minuteOf(schedule.endTime) });
    shiftsOf.set(schedule.userId, list);
  }
  const monthWeeks = new Set(period.weeks);

  return userIds
    // An account of another facility, or one that no longer exists, is never reported.
    .filter((userId) => nameOf.has(userId))
    .map((userId): CounterRow => {
      const member = staffOf.get(userId);
      const weeklyMinutes = member?.weeklyMinutes ?? rules.weeklyMinutes;
      const allWeeks = summarizeWeeks(shiftsOf.get(userId) ?? [], rules, holidayDays, weeklyMinutes, today);
      const weeks = allWeeks.filter((week) => monthWeeks.has(week.weekStart));
      const own = adjustments.filter((adjustment) => adjustment.userId === userId);
      const inPeriod = (kind: AdjustmentKind) => own.filter((a) => a.kind === kind && !a.cancelledAt && toDay(a.date) >= period.from && toDay(a.date) <= period.to).reduce((sum, a) => sum + a.minutes, 0);
      const leaveDays = leaves
        .filter((leave) => leave.staffMember.tenantUserId === userId)
        .reduce((sum, leave) => {
          const start = toDay(leave.startDate) < period.from ? dayDate(period.from) : leave.startDate;
          const end = toDay(leave.endDate) > period.to ? dayDate(period.to) : leave.endDate;
          return sum + countLeaveDays(start, end, leave.dayCount as DayCount);
        }, 0);
      return {
        userId, fullName: nameOf.get(userId) ?? "", matricule: member?.matricule ?? null, cadre: member?.cadre ?? null, staffMemberId: member?.id ?? null,
        weeklyMinutes, ownWeeklyMinutes: member?.weeklyMinutes != null,
        totals: totalOf(weeks), weeks, leaveDays, recoveryMinutes: inPeriod("recovery"), paymentMinutes: inPeriod("payment"),
        balance: counterBalance(totalOf(allWeeks).overtime, own.map((a): Adjustment => ({ kind: a.kind, minutes: a.minutes, cancelled: a.cancelledAt !== null }))),
        adjustments: own.map((a) => ({
          id: a.id, kind: a.kind, minutes: a.minutes, date: toDay(a.date), note: a.note, createdByName: nameOf.get(a.createdById) ?? null,
          cancelled: a.cancelledAt !== null, cancelledByName: a.cancelledById ? nameOf.get(a.cancelledById) ?? null : null,
        })),
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

// The days a month's report covers (whole weeks, see weeksOfMonth).
export const periodOf = (month: string) => {
  const period = weeksOfMonth(month);
  return period && { from: period.from, to: period.to };
};

// One line of the audit trail (identifiers and figures, never a note's text).
export async function auditWorkingTime(request: Request, access: LeaveAccess, action: string, resourceId: string, payload: Record<string, unknown> = {}) {
  await recordAuditEvent({
    tenantId: access.tenantId,
    actorId: access.userId,
    actorType: "tenant_user",
    action: `hr.${action}`,
    resourceType: "working_time",
    resourceId,
    payload,
    ...extractRequestMeta(request.headers),
  });
}
