// Staff leave: validation, day counting, balances and visibility (docs/adr/0020).
// Pure: no database, no clock. Unit-tested in leave.test.ts.

export type LeaveInput<T> = { ok: true; value: T } | { ok: false; error: LeaveError };
export type LeaveError =
  | "invalid_body"
  | "invalid_name"
  | "invalid_annual_days"
  | "invalid_day_count"
  | "invalid_carry_over"
  | "invalid_staff"
  | "invalid_type"
  | "invalid_dates"
  | "period_too_long"
  | "period_out_of_range"
  | "invalid_reason"
  | "invalid_action"
  | "invalid_opinion"
  | "invalid_note"
  | "note_required"
  | "invalid_year"
  | "invalid_days";

const ok = <T>(value: T): LeaveInput<T> => ({ ok: true, value });
const fail = <T>(error: LeaveError): LeaveInput<T> => ({ ok: false, error });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;

export const DAY_COUNTS = ["calendar", "working_days"] as const;
export type DayCount = (typeof DAY_COUNTS)[number];
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export const LEAVE_LIMITS = { name: 80, reason: 500, note: 300, days: 366, periodDays: 366 } as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isDays = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LEAVE_LIMITS.days;

function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Rejects 2027-02-30, which Date would silently roll over to March.
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function optionalText(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const text = value.trim();
  return text.length > max ? "invalid" : text || null;
}

// ── Leave types ──────────────────────────────────────────────────────────────

export interface LeaveTypeInput {
  name: string;
  annualDays: number | null;
  dayCount: DayCount;
  carryOverMaxDays: number;
  requiresDocument: boolean;
  confidential: boolean;
  isActive: boolean;
}

// Creation: every field (defaults applied); update (`partial`): only the fields present.
export function parseLeaveType(body: unknown, { partial }: { partial: boolean }): LeaveInput<Partial<LeaveTypeInput>> {
  if (!isRecord(body)) return fail("invalid_body");
  const value: Partial<LeaveTypeInput> = {};
  const has = (key: string) => !partial || body[key] !== undefined;

  if (has("name")) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > LEAVE_LIMITS.name) return fail("invalid_name");
    value.name = body.name.trim();
  }
  if (has("annualDays")) {
    const days = body.annualDays;
    if (days === undefined || days === null || days === "") value.annualDays = null;
    else if (!isDays(days)) return fail("invalid_annual_days");
    else value.annualDays = days;
  }
  if (has("dayCount")) {
    const mode = body.dayCount ?? "calendar";
    if (!DAY_COUNTS.includes(mode as DayCount)) return fail("invalid_day_count");
    value.dayCount = mode as DayCount;
  }
  if (has("carryOverMaxDays")) {
    const days = body.carryOverMaxDays ?? 0;
    if (!isDays(days)) return fail("invalid_carry_over");
    value.carryOverMaxDays = days;
  }
  for (const flag of ["requiresDocument", "confidential"] as const) {
    if (has(flag)) value[flag] = body[flag] === true;
  }
  if (has("isActive")) value.isActive = body.isActive === undefined ? true : body.isActive === true;
  return ok(value);
}

// ── Counting days ────────────────────────────────────────────────────────────

// Inclusive count from `start` to `end` (UTC dates). "working_days" leaves Sundays out
// ("jours ouvrables"). Public holidays are not known to MedCare and are counted.
export function countLeaveDays(start: Date, end: Date, mode: DayCount): number {
  if (end < start) return 0;
  const total = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
  if (mode === "calendar") return total;
  const fullWeeks = Math.floor(total / 7);
  let sundays = fullWeeks;
  for (let offset = fullWeeks * 7; offset < total; offset++) {
    if (new Date(start.getTime() + offset * DAY_MS).getUTCDay() === 0) sundays++;
  }
  return total - sundays;
}

// Days of a leave that fall in `year`: a leave over New Year counts in both years' balances.
export function leaveDaysInYear(start: Date, end: Date, mode: DayCount, year: number): number {
  const from = new Date(Math.max(start.getTime(), Date.UTC(year, 0, 1)));
  const to = new Date(Math.min(end.getTime(), Date.UTC(year, 11, 31)));
  return countLeaveDays(from, to, mode);
}

export function yearsOf(start: Date, end: Date): number[] {
  const years: number[] = [];
  for (let year = start.getUTCFullYear(); year <= end.getUTCFullYear(); year++) years.push(year);
  return years;
}

export const periodsOverlap = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean => aStart <= bEnd && bStart <= aEnd;

// ── Requests ─────────────────────────────────────────────────────────────────

export interface LeaveRequestInput {
  // Null: the caller asks for themself.
  staffMemberId: string | null;
  leaveTypeId: string;
  startDate: Date;
  endDate: Date;
  reason: string | null;
}

// `today` bounds the period: from the start of last year (a sick leave is often entered
// afterwards) to the end of next year.
export function parseLeaveRequest(body: unknown, today: Date): LeaveInput<LeaveRequestInput> {
  if (!isRecord(body)) return fail("invalid_body");
  const staff = body.staffMemberId;
  if (staff !== undefined && staff !== null && (typeof staff !== "string" || !UUID.test(staff))) return fail("invalid_staff");
  if (typeof body.leaveTypeId !== "string" || !UUID.test(body.leaveTypeId)) return fail("invalid_type");
  const startDate = parseDay(body.startDate);
  const endDate = parseDay(body.endDate);
  if (!startDate || !endDate || endDate < startDate) return fail("invalid_dates");
  if (countLeaveDays(startDate, endDate, "calendar") > LEAVE_LIMITS.periodDays) return fail("period_too_long");
  const year = today.getUTCFullYear();
  if (startDate.getUTCFullYear() < year - 1 || endDate.getUTCFullYear() > year + 1) return fail("period_out_of_range");
  const reason = optionalText(body.reason, LEAVE_LIMITS.reason);
  if (reason === "invalid") return fail("invalid_reason");
  return ok({ staffMemberId: typeof staff === "string" ? staff : null, leaveTypeId: body.leaveTypeId, startDate, endDate, reason });
}

export type LeaveAction =
  | { action: "opinion"; opinion: "favourable" | "unfavourable"; note: string | null }
  | { action: "approve"; note: string | null; documentReceived: boolean }
  | { action: "reject"; note: string }
  | { action: "cancel"; note: string | null };

export function parseLeaveAction(body: unknown): LeaveInput<LeaveAction> {
  if (!isRecord(body)) return fail("invalid_body");
  const note = optionalText(body.note, LEAVE_LIMITS.note);
  if (note === "invalid") return fail("invalid_note");
  switch (body.action) {
    case "opinion":
      if (body.opinion !== "favourable" && body.opinion !== "unfavourable") return fail("invalid_opinion");
      return ok({ action: "opinion", opinion: body.opinion, note });
    case "approve":
      return ok({ action: "approve", note, documentReceived: body.documentReceived === true });
    case "reject":
      // A refusal is always explained to the person.
      return note ? ok({ action: "reject", note }) : fail("note_required");
    case "cancel":
      return ok({ action: "cancel", note });
    default:
      return fail("invalid_action");
  }
}

// ── Balances ─────────────────────────────────────────────────────────────────

export interface BalanceInput {
  staffMemberId: string;
  leaveTypeId: string;
  year: number;
  entitledDays: number;
  carriedDays: number;
}

export function parseYear(value: unknown, today: Date): number | null {
  const year = typeof value === "string" && /^\d{4}$/.test(value) ? Number(value) : value;
  const current = today.getUTCFullYear();
  return typeof year === "number" && Number.isInteger(year) && year >= current - 5 && year <= current + 1 ? year : null;
}

export function parseBalance(body: unknown, today: Date): LeaveInput<BalanceInput> {
  if (!isRecord(body)) return fail("invalid_body");
  if (typeof body.staffMemberId !== "string" || !UUID.test(body.staffMemberId)) return fail("invalid_staff");
  if (typeof body.leaveTypeId !== "string" || !UUID.test(body.leaveTypeId)) return fail("invalid_type");
  const year = parseYear(body.year, today);
  if (year === null) return fail("invalid_year");
  if (!isDays(body.entitledDays) || !isDays(body.carriedDays ?? 0)) return fail("invalid_days");
  return ok({ staffMemberId: body.staffMemberId, leaveTypeId: body.leaveTypeId, year, entitledDays: body.entitledDays, carriedDays: (body.carriedDays as number | undefined) ?? 0 });
}

export interface BalanceRequest {
  startDate: Date;
  endDate: Date;
  dayCount: DayCount;
  status: LeaveStatus;
}

export interface BalanceSummary {
  // Null: this type has no quota.
  entitled: number | null;
  carried: number;
  approved: number;
  pending: number;
  // What can still be asked for: pending requests are already set aside. Null without quota.
  remaining: number | null;
}

// `override`: the person's LeaveBalance row for that type and year, if any.
export function summarizeBalance(
  annualDays: number | null,
  override: { entitledDays: number; carriedDays: number } | null,
  requests: readonly BalanceRequest[],
  year: number
): BalanceSummary {
  let approved = 0;
  let pending = 0;
  for (const request of requests) {
    if (request.status !== "approved" && request.status !== "pending") continue;
    const days = leaveDaysInYear(request.startDate, request.endDate, request.dayCount, year);
    if (request.status === "approved") approved += days;
    else pending += days;
  }
  const entitled = override ? override.entitledDays : annualDays;
  const carried = override?.carriedDays ?? 0;
  return { entitled, carried, approved, pending, remaining: entitled === null ? null : entitled + carried - approved - pending };
}

// Days carried to the next year: what is left, never negative, capped by the type.
// Pending requests of the closing year are not deducted: an unanswered request took nothing.
export function carriedOver(summary: BalanceSummary, carryOverMaxDays: number): number {
  if (summary.entitled === null) return 0;
  const left = summary.entitled + summary.carried - summary.approved;
  return Math.max(0, Math.min(left, carryOverMaxDays));
}

// ── Who may do what, who sees what ───────────────────────────────────────────

export interface LeaveViewer {
  userId: string;
  // The viewer's own staff record, if their account is linked to one.
  staffMemberId: string | null;
  // MODULE_HR actions (administrators hold all of them).
  canRead: boolean;
  canCreate: boolean;
  canDecide: boolean;
  // Services the viewer is the head of.
  headOfDepartmentIds: readonly string[];
}

export interface LeaveSubject {
  staffMemberId: string;
  // User account of the person on leave, if any.
  staffUserId: string | null;
  departmentId: string | null;
}

export const isOwnLeave = (viewer: LeaveViewer, subject: LeaveSubject): boolean =>
  (viewer.staffMemberId !== null && viewer.staffMemberId === subject.staffMemberId) || (subject.staffUserId !== null && subject.staffUserId === viewer.userId);

export const isHeadOf = (viewer: LeaveViewer, subject: LeaveSubject): boolean =>
  subject.departmentId !== null && viewer.headOfDepartmentIds.includes(subject.departmentId);

export const canViewLeave = (viewer: LeaveViewer, subject: LeaveSubject): boolean =>
  viewer.canRead || isOwnLeave(viewer, subject) || isHeadOf(viewer, subject);

// The reason, and for a confidential type the type itself, are for the person and for those
// who decide. A head of service, or a holder of `read` only, sees an absence and its dates.
export const canSeePrivateDetails = (viewer: LeaveViewer, subject: LeaveSubject): boolean =>
  viewer.canDecide || isOwnLeave(viewer, subject);

export type LeaveActionRefusal = "forbidden" | "own_request" | "not_pending" | "not_cancellable";

// Null: allowed. Nobody gives an opinion on, or decides, their own leave: not even an
// administrator.
export function leaveActionRefusal(action: LeaveAction["action"], status: LeaveStatus, viewer: LeaveViewer, subject: LeaveSubject): LeaveActionRefusal | null {
  const own = isOwnLeave(viewer, subject);
  switch (action) {
    case "opinion":
      if (!isHeadOf(viewer, subject)) return "forbidden";
      if (own) return "own_request";
      return status === "pending" ? null : "not_pending";
    case "approve":
    case "reject":
      if (!viewer.canDecide) return "forbidden";
      if (own) return "own_request";
      return status === "pending" ? null : "not_pending";
    case "cancel":
      // The person withdraws a request not yet answered; a decider cancels a pending or a
      // granted leave (the person came back early, the leave was entered by mistake).
      if (status === "pending" && (own || viewer.canDecide)) return null;
      if (status === "approved" && viewer.canDecide && !own) return null;
      if (!own && !viewer.canDecide) return "forbidden";
      return "not_cancellable";
  }
}

// ── Cover ────────────────────────────────────────────────────────────────────

export interface CoverColleague {
  staffMemberId: string;
  // Granted leaves of that colleague.
  leaves: readonly { startDate: Date; endDate: Date }[];
}

// Of the colleagues of the same cadre in the same service, how many are already on a granted
// leave on at least one day of the period. `present` is the worst case if this one is granted.
export function coverDuring(colleagues: readonly CoverColleague[], startDate: Date, endDate: Date): { colleagues: number; onLeave: number; present: number } {
  const onLeave = colleagues.filter((colleague) => colleague.leaves.some((leave) => periodsOverlap(leave.startDate, leave.endDate, startDate, endDate))).length;
  return { colleagues: colleagues.length, onLeave, present: colleagues.length - onLeave };
}
