// Working time (docs/adr/0022): hours are counted from the planning, with the facility's own
// rules. Pure, unit-tested in working-time.test.ts. Durations are whole minutes; days are
// "YYYY-MM-DD" strings, handled in UTC so that no time zone shifts them.

export type TimeInput<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): TimeInput<T> => ({ ok: true, value });
const fail = <T>(error: string): TimeInput<T> => ({ ok: false, error });

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MINUTES = 1440;
const DAY_MS = 86_400_000;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// ── Days and weeks ──────────────────────────────────────────────────────────

export const toDay = (date: Date): string => date.toISOString().slice(0, 10);
const fromDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const addDays = (day: string, count: number): string => toDay(new Date(fromDay(day).getTime() + count * DAY_MS));
// 0 = Sunday … 6 = Saturday.
const weekdayOf = (day: string): number => fromDay(day).getUTCDay();
// Weeks run from Monday to Sunday.
export const weekStartOf = (day: string): string => addDays(day, -((weekdayOf(day) + 6) % 7));

export function isRealDay(value: unknown): value is string {
  return typeof value === "string" && DAY.test(value) && !Number.isNaN(fromDay(value).getTime()) && toDay(fromDay(value)) === value;
}

// A month is reported as the whole weeks that END in it: a week is never split between two
// pay periods, and each week belongs to exactly one month.
export function weeksOfMonth(month: string): { from: string; to: string; weeks: string[] } | null {
  if (!MONTH.test(month)) return null;
  const first = `${month}-01`;
  // Monday of the week whose Sunday is the first Sunday of the month.
  let monday = addDays(first, ((7 - weekdayOf(first)) % 7) - 6);
  const weeks: string[] = [];
  while (addDays(monday, 6).slice(0, 7) === month) {
    weeks.push(monday);
    monday = addDays(monday, 7);
  }
  return { from: weeks[0], to: addDays(weeks[weeks.length - 1], 6), weeks };
}

// ── Rules of the facility ───────────────────────────────────────────────────

export type WeekendDays = "sunday" | "saturday_sunday";
export interface WorkTimeRules {
  weeklyMinutes: number;
  nightStartMinute: number;
  nightEndMinute: number;
  weekendDays: WeekendDays;
  // A Monday.
  counterStartDate: string;
}

export const WORK_TIME_LIMITS = { weeklyMinMinutes: 60, weeklyMaxMinutes: 84 * 60, adjustmentMaxMinutes: 200 * 60, note: 300, holidayName: 80 } as const;

const clockToMinute = (value: unknown): number | null => {
  const match = typeof value === "string" ? CLOCK.exec(value) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
export const minuteToClock = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

// Hours typed by a person, by half hours, turned into minutes.
function hoursToMinutes(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const minutes = value * 60;
  return Number.isInteger(minutes) && minutes % 30 === 0 ? minutes : null;
}

export function parseWeeklyHours(value: unknown): number | null {
  const minutes = hoursToMinutes(value);
  return minutes !== null && minutes >= WORK_TIME_LIMITS.weeklyMinMinutes && minutes <= WORK_TIME_LIMITS.weeklyMaxMinutes ? minutes : null;
}

export function parseRules(body: unknown): TimeInput<WorkTimeRules> {
  if (!isRecord(body)) return fail("invalid_body");
  const weeklyMinutes = parseWeeklyHours(body.weeklyHours);
  if (weeklyMinutes === null) return fail("invalid_weekly_hours");
  const nightStartMinute = clockToMinute(body.nightStart);
  const nightEndMinute = clockToMinute(body.nightEnd);
  if (nightStartMinute === null || nightEndMinute === null || nightStartMinute === nightEndMinute) return fail("invalid_night_window");
  if (body.weekendDays !== "sunday" && body.weekendDays !== "saturday_sunday") return fail("invalid_weekend_days");
  if (!isRealDay(body.counterStartDate)) return fail("invalid_counter_start");
  // Overtime is counted by whole weeks: the counter starts on the Monday of the chosen week.
  return ok({ weeklyMinutes, nightStartMinute, nightEndMinute, weekendDays: body.weekendDays, counterStartDate: weekStartOf(body.counterStartDate) });
}

export function parseHoliday(body: unknown): TimeInput<{ date: string; name: string }> {
  if (!isRecord(body)) return fail("invalid_body");
  if (!isRealDay(body.date)) return fail("invalid_date");
  if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > WORK_TIME_LIMITS.holidayName) return fail("invalid_name");
  return ok({ date: body.date, name: body.name.trim() });
}

export const parseMonth = (value: unknown): string | null => (typeof value === "string" && MONTH.test(value) && Number(value.slice(0, 4)) >= 2000 && Number(value.slice(0, 4)) <= 2100 ? value : null);

// ── Counting a shift ────────────────────────────────────────────────────────

export interface Shift {
  date: string;
  shiftType: string;
  status: string;
  // Minutes from midnight. An end at or before the start is on the next day.
  startMinute: number;
  endMinute: number;
}

export interface Minutes {
  worked: number;
  night: number;
  weekend: number;
  holiday: number;
}

// A shift someone was marked absent from, or that was given to a substitute (who has their
// own line), is not worked. "off" is a rest day, and on-call is counted in days, not hours.
export const isWorkedShift = (shift: Shift): boolean => shift.shiftType !== "off" && shift.shiftType !== "on_call" && shift.status !== "absent" && shift.status !== "replaced";

const overlap = (aStart: number, aEnd: number, bStart: number, bEnd: number): number => Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
function nightMinutes(from: number, to: number, rules: Pick<WorkTimeRules, "nightStartMinute" | "nightEndMinute">): number {
  const { nightStartMinute: start, nightEndMinute: end } = rules;
  return start < end ? overlap(from, to, start, end) : overlap(from, to, 0, end) + overlap(from, to, start, DAY_MINUTES);
}
const isWeekend = (day: string, weekendDays: WeekendDays): boolean => weekdayOf(day) === 0 || (weekendDays === "saturday_sunday" && weekdayOf(day) === 6);

// The part of a shift after midnight is counted with the day it actually falls on: a night
// that starts on Saturday is half weekend where only Sunday is one.
export function shiftMinutes(shift: Shift, rules: WorkTimeRules, holidays: ReadonlySet<string>): Minutes {
  const total: Minutes = { worked: 0, night: 0, weekend: 0, holiday: 0 };
  if (!isWorkedShift(shift)) return total;
  const end = shift.endMinute <= shift.startMinute ? shift.endMinute + DAY_MINUTES : shift.endMinute;
  const parts: [string, number, number][] = [[shift.date, shift.startMinute, Math.min(end, DAY_MINUTES)]];
  if (end > DAY_MINUTES) parts.push([addDays(shift.date, 1), 0, end - DAY_MINUTES]);
  for (const [day, from, to] of parts) {
    total.worked += to - from;
    total.night += nightMinutes(from, to, rules);
    if (isWeekend(day, rules.weekendDays)) total.weekend += to - from;
    if (holidays.has(day)) total.holiday += to - from;
  }
  return total;
}

// ── Counting weeks ──────────────────────────────────────────────────────────

export interface WeekSummary extends Minutes {
  weekStart: string;
  overtime: number;
  onCallDays: number;
  absences: number;
  // Shifts after `today`: planned, not yet worked, and counted nowhere else.
  plannedShifts: number;
}

const emptyWeek = (weekStart: string): WeekSummary => ({ weekStart, worked: 0, night: 0, weekend: 0, holiday: 0, overtime: 0, onCallDays: 0, absences: 0, plannedShifts: 0 });

// One line per week that has a shift, oldest first. A shift belongs to the week of the day
// it starts on. Overtime is what a week exceeds `weeklyMinutes` by; a short week owes nothing.
export function summarizeWeeks(shifts: readonly Shift[], rules: WorkTimeRules, holidays: ReadonlySet<string>, weeklyMinutes: number, today: string): WeekSummary[] {
  const weeks = new Map<string, WeekSummary>();
  for (const shift of shifts) {
    const weekStart = weekStartOf(shift.date);
    const week = weeks.get(weekStart) ?? emptyWeek(weekStart);
    weeks.set(weekStart, week);
    if (shift.shiftType === "off") continue;
    if (shift.date > today) { week.plannedShifts += 1; continue; }
    if (shift.status === "absent") { week.absences += 1; continue; }
    if (shift.status === "replaced") continue;
    if (shift.shiftType === "on_call") { week.onCallDays += 1; continue; }
    const minutes = shiftMinutes(shift, rules, holidays);
    week.worked += minutes.worked;
    week.night += minutes.night;
    week.weekend += minutes.weekend;
    week.holiday += minutes.holiday;
  }
  for (const week of weeks.values()) week.overtime = Math.max(0, week.worked - weeklyMinutes);
  return [...weeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export type Totals = Omit<WeekSummary, "weekStart">;
export function totalOf(weeks: readonly WeekSummary[]): Totals {
  const total: Totals = { worked: 0, night: 0, weekend: 0, holiday: 0, overtime: 0, onCallDays: 0, absences: 0, plannedShifts: 0 };
  for (const week of weeks) for (const key of Object.keys(total) as (keyof Totals)[]) total[key] += week[key];
  return total;
}

// ── The hours counter ───────────────────────────────────────────────────────

export const ADJUSTMENT_KINDS = ["recovery", "payment", "correction"] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];
export interface Adjustment {
  kind: AdjustmentKind;
  minutes: number;
  cancelled: boolean;
}

// Overtime earned since the counter started, less the rest taken in return and the overtime
// paid, plus the signed corrections. Cancelled movements do not count.
export function counterBalance(overtimeMinutes: number, adjustments: readonly Adjustment[]): number {
  let balance = overtimeMinutes;
  for (const adjustment of adjustments) {
    if (adjustment.cancelled) continue;
    balance += adjustment.kind === "correction" ? adjustment.minutes : -adjustment.minutes;
  }
  return balance;
}

export interface AdjustmentInput {
  kind: AdjustmentKind;
  minutes: number;
  date: string;
  note: string | null;
}

export function parseAdjustment(body: unknown, rules: Pick<WorkTimeRules, "counterStartDate">, today: string): TimeInput<AdjustmentInput> {
  if (!isRecord(body)) return fail("invalid_body");
  if (!(ADJUSTMENT_KINDS as readonly unknown[]).includes(body.kind)) return fail("invalid_kind");
  const kind = body.kind as AdjustmentKind;
  const minutes = hoursToMinutes(body.hours);
  if (minutes === null || minutes === 0 || Math.abs(minutes) > WORK_TIME_LIMITS.adjustmentMaxMinutes || (kind !== "correction" && minutes < 0)) return fail("invalid_hours");
  if (!isRealDay(body.date) || body.date < rules.counterStartDate || body.date > today) return fail("invalid_date");
  if (body.note !== undefined && body.note !== null && typeof body.note !== "string") return fail("invalid_note");
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > WORK_TIME_LIMITS.note) return fail("invalid_note");
  // A correction changes a counter by hand: it always says why.
  if (kind === "correction" && note.length < 3) return fail("note_required");
  return ok({ kind, minutes, date: body.date, note: note || null });
}

// Rest or pay cannot be taken from hours that were not earned.
export const exceedsBalance = (input: Pick<AdjustmentInput, "kind" | "minutes">, balance: number): boolean => input.kind !== "correction" && input.minutes > balance;

// ── Who may do what ─────────────────────────────────────────────────────────

export interface TimeViewer {
  userId: string;
  canRead: boolean;
  canUpdate: boolean;
}
export const canViewCounter = (viewer: TimeViewer, userId: string): boolean => viewer.canRead || viewer.userId === userId;
// Nobody moves their own counter.
export function adjustRefusal(viewer: TimeViewer, userId: string): "forbidden" | "own_counter" | null {
  if (!viewer.canUpdate) return "forbidden";
  return viewer.userId === userId ? "own_counter" : null;
}

// ── Pay export ──────────────────────────────────────────────────────────────

export interface PayRow {
  matricule: string | null;
  fullName: string;
  cadre: string | null;
  weeklyMinutes: number;
  totals: Totals;
  leaveDays: number;
  recoveryMinutes: number;
  paymentMinutes: number;
  balance: number;
}

const PAY_HEADERS = {
  fr: ["Matricule", "Nom", "Cadre", "Heures hebdomadaires", "Heures travaillées", "dont nuit", "dont week-end", "dont jours fériés", "Heures supplémentaires", "Jours d'astreinte", "Postes non assurés", "Jours de congé accordés", "Heures récupérées", "Heures supplémentaires payées", "Compteur d'heures"],
  en: ["Staff number", "Name", "Cadre", "Weekly hours", "Hours worked", "of which night", "of which weekend", "of which public holidays", "Overtime", "On-call days", "Shifts not worked", "Leave days granted", "Hours recovered", "Overtime paid", "Hours counter"],
} as const;

// Hours with two decimals, as a number: a payroll sheet adds them up.
export const toHours = (minutes: number): number => Math.round((minutes / 60) * 100) / 100;

export function payRows(rows: readonly PayRow[], language: "fr" | "en"): (string | number | null)[][] {
  return [
    [...PAY_HEADERS[language]],
    ...rows.map((row) => [
      row.matricule, row.fullName, row.cadre, toHours(row.weeklyMinutes), toHours(row.totals.worked), toHours(row.totals.night), toHours(row.totals.weekend),
      toHours(row.totals.holiday), toHours(row.totals.overtime), row.totals.onCallDays, row.totals.absences, row.leaveDays, toHours(row.recoveryMinutes),
      toHours(row.paymentMinutes), toHours(row.balance),
    ]),
  ];
}
