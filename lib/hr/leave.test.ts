import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canSeePrivateDetails,
  canViewLeave,
  carriedOver,
  countLeaveDays,
  coverDuring,
  leaveActionRefusal,
  leaveDaysInYear,
  parseBalance,
  parseLeaveAction,
  parseLeaveRequest,
  parseLeaveType,
  periodsOverlap,
  summarizeBalance,
  yearsOf,
  type LeaveSubject,
  type LeaveViewer,
} from "./leave";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const TODAY = day("2027-01-05");
const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

describe("parseLeaveType", () => {
  it("applies defaults on creation", () => {
    assert.deepEqual(parseLeaveType({ name: "  Congé annuel " }, { partial: false }), {
      ok: true,
      value: { name: "Congé annuel", annualDays: null, dayCount: "calendar", carryOverMaxDays: 0, requiresDocument: false, confidential: false, isActive: true },
    });
  });

  it("keeps only the fields sent on update", () => {
    assert.deepEqual(parseLeaveType({ annualDays: 30 }, { partial: true }), { ok: true, value: { annualDays: 30 } });
    assert.deepEqual(parseLeaveType({ isActive: false }, { partial: true }), { ok: true, value: { isActive: false } });
  });

  it("refuses bad values", () => {
    const error = (body: unknown) => {
      const parsed = parseLeaveType(body, { partial: false });
      return parsed.ok ? null : parsed.error;
    };
    assert.equal(error(null), "invalid_body");
    assert.equal(error({ name: " " }), "invalid_name");
    assert.equal(error({ name: "x".repeat(81) }), "invalid_name");
    assert.equal(error({ name: "A", annualDays: -1 }), "invalid_annual_days");
    assert.equal(error({ name: "A", annualDays: 1.5 }), "invalid_annual_days");
    assert.equal(error({ name: "A", annualDays: "30" }), "invalid_annual_days");
    assert.equal(error({ name: "A", annualDays: 367 }), "invalid_annual_days");
    assert.equal(error({ name: "A", dayCount: "business" }), "invalid_day_count");
    assert.equal(error({ name: "A", carryOverMaxDays: -2 }), "invalid_carry_over");
  });
});

describe("counting days", () => {
  it("counts both ends", () => {
    assert.equal(countLeaveDays(day("2027-01-04"), day("2027-01-04"), "calendar"), 1);
    assert.equal(countLeaveDays(day("2027-01-04"), day("2027-01-10"), "calendar"), 7);
    assert.equal(countLeaveDays(day("2027-01-10"), day("2027-01-04"), "calendar"), 0);
  });

  it("working days leave Sundays out, and only Sundays", () => {
    // 2027-01-04 is a Monday, 2027-01-10 a Sunday.
    assert.equal(countLeaveDays(day("2027-01-04"), day("2027-01-10"), "working_days"), 6);
    assert.equal(countLeaveDays(day("2027-01-09"), day("2027-01-09"), "working_days"), 1);
    assert.equal(countLeaveDays(day("2027-01-10"), day("2027-01-10"), "working_days"), 0);
    assert.equal(countLeaveDays(day("2027-01-10"), day("2027-01-17"), "working_days"), 6);
    assert.equal(countLeaveDays(day("2027-01-01"), day("2027-01-31"), "working_days"), 26);
  });

  it("splits a leave over New Year between the two years", () => {
    const start = day("2026-12-28");
    const end = day("2027-01-03");
    assert.equal(leaveDaysInYear(start, end, "calendar", 2026), 4);
    assert.equal(leaveDaysInYear(start, end, "calendar", 2027), 3);
    assert.equal(leaveDaysInYear(start, end, "calendar", 2028), 0);
    assert.deepEqual(yearsOf(start, end), [2026, 2027]);
  });

  it("periods touching on one day overlap", () => {
    assert.equal(periodsOverlap(day("2027-01-01"), day("2027-01-05"), day("2027-01-05"), day("2027-01-09")), true);
    assert.equal(periodsOverlap(day("2027-01-01"), day("2027-01-05"), day("2027-01-06"), day("2027-01-09")), false);
  });
});

describe("parseLeaveRequest", () => {
  const body = { leaveTypeId: ID, startDate: "2027-02-01", endDate: "2027-02-05", reason: "  Repos " };
  const error = (over: object) => {
    const parsed = parseLeaveRequest({ ...body, ...over }, TODAY);
    return parsed.ok ? null : parsed.error;
  };

  it("accepts a request for oneself or for someone", () => {
    assert.deepEqual(parseLeaveRequest(body, TODAY), {
      ok: true,
      value: { staffMemberId: null, leaveTypeId: ID, startDate: day("2027-02-01"), endDate: day("2027-02-05"), reason: "Repos" },
    });
    const forSomeone = parseLeaveRequest({ ...body, staffMemberId: ID2 }, TODAY);
    assert.equal(forSomeone.ok && forSomeone.value.staffMemberId, ID2);
  });

  it("refuses bad identifiers, dates and periods", () => {
    assert.equal(error({ staffMemberId: "me" }), "invalid_staff");
    assert.equal(error({ leaveTypeId: "x" }), "invalid_type");
    assert.equal(error({ startDate: "01/02/2027" }), "invalid_dates");
    assert.equal(error({ startDate: "2027-02-30" }), "invalid_dates");
    assert.equal(error({ endDate: "2027-01-31" }), "invalid_dates");
    assert.equal(error({ startDate: "2027-01-01", endDate: "2028-01-02" }), "period_too_long");
    assert.equal(error({ startDate: "2025-12-31", endDate: "2026-01-02" }), "period_out_of_range");
    assert.equal(error({ startDate: "2028-12-30", endDate: "2029-01-01" }), "period_out_of_range");
    assert.equal(error({ reason: "x".repeat(501) }), "invalid_reason");
    assert.equal(error({ reason: 12 }), "invalid_reason");
  });

  it("allows last year (sick leave entered afterwards) and next year", () => {
    assert.equal(error({ startDate: "2026-01-01", endDate: "2026-01-03" }), null);
    assert.equal(error({ startDate: "2028-12-01", endDate: "2028-12-31" }), null);
  });
});

describe("parseLeaveAction", () => {
  it("parses each action", () => {
    assert.deepEqual(parseLeaveAction({ action: "opinion", opinion: "favourable" }), { ok: true, value: { action: "opinion", opinion: "favourable", note: null } });
    assert.deepEqual(parseLeaveAction({ action: "approve", documentReceived: true, note: " ok " }), { ok: true, value: { action: "approve", note: "ok", documentReceived: true } });
    assert.deepEqual(parseLeaveAction({ action: "reject", note: "Effectif" }), { ok: true, value: { action: "reject", note: "Effectif" } });
    assert.deepEqual(parseLeaveAction({ action: "cancel" }), { ok: true, value: { action: "cancel", note: null } });
  });

  it("refuses an unknown action, a bad opinion, a refusal without reason", () => {
    const error = (body: unknown) => {
      const parsed = parseLeaveAction(body);
      return parsed.ok ? null : parsed.error;
    };
    assert.equal(error({ action: "delete" }), "invalid_action");
    assert.equal(error({ action: "opinion", opinion: "maybe" }), "invalid_opinion");
    assert.equal(error({ action: "reject", note: "  " }), "note_required");
    assert.equal(error({ action: "approve", note: "x".repeat(301) }), "invalid_note");
  });
});

describe("balances", () => {
  const request = (startDate: string, endDate: string, status: "pending" | "approved" | "rejected" | "cancelled") =>
    ({ startDate: day(startDate), endDate: day(endDate), dayCount: "calendar" as const, status });

  it("sets pending days aside and ignores refused and cancelled requests", () => {
    const requests = [
      request("2027-03-01", "2027-03-10", "approved"),
      request("2027-06-01", "2027-06-05", "pending"),
      request("2027-07-01", "2027-07-31", "rejected"),
      request("2027-08-01", "2027-08-31", "cancelled"),
    ];
    assert.deepEqual(summarizeBalance(30, null, requests, 2027), { entitled: 30, carried: 0, approved: 10, pending: 5, remaining: 15 });
  });

  it("a personal row replaces the type's entitlement and adds carried days", () => {
    assert.deepEqual(summarizeBalance(30, { entitledDays: 18, carriedDays: 4 }, [], 2027), { entitled: 18, carried: 4, approved: 0, pending: 0, remaining: 22 });
  });

  it("has no remainder without a quota, but still counts", () => {
    assert.deepEqual(summarizeBalance(null, null, [request("2027-03-01", "2027-03-03", "approved")], 2027), { entitled: null, carried: 0, approved: 3, pending: 0, remaining: null });
  });

  it("counts only the days of the year asked", () => {
    const overNewYear = [request("2026-12-28", "2027-01-03", "approved")];
    assert.equal(summarizeBalance(30, null, overNewYear, 2026).approved, 4);
    assert.equal(summarizeBalance(30, null, overNewYear, 2027).approved, 3);
  });

  it("carries what is left, capped, never negative, never without quota", () => {
    const summary = (approved: number, pending = 0) => ({ entitled: 30, carried: 0, approved, pending, remaining: 30 - approved - pending });
    assert.equal(carriedOver(summary(20), 15), 10);
    assert.equal(carriedOver(summary(5), 15), 15);
    assert.equal(carriedOver(summary(34), 15), 0);
    assert.equal(carriedOver(summary(20, 6), 15), 10);
    assert.equal(carriedOver(summary(20), 0), 0);
    assert.equal(carriedOver({ entitled: null, carried: 0, approved: 3, pending: 0, remaining: null }, 15), 0);
  });

  it("parseBalance validates identifiers, year and days", () => {
    const body = { staffMemberId: ID, leaveTypeId: ID2, year: 2027, entitledDays: 30 };
    assert.deepEqual(parseBalance(body, TODAY), { ok: true, value: { ...body, carriedDays: 0 } });
    const error = (over: object) => {
      const parsed = parseBalance({ ...body, ...over }, TODAY);
      return parsed.ok ? null : parsed.error;
    };
    assert.equal(error({ staffMemberId: "x" }), "invalid_staff");
    assert.equal(error({ year: 2030 }), "invalid_year");
    assert.equal(error({ year: 2021 }), "invalid_year");
    assert.equal(error({ entitledDays: -1 }), "invalid_days");
    assert.equal(error({ carriedDays: 400 }), "invalid_days");
  });
});

describe("rights", () => {
  const subject: LeaveSubject = { staffMemberId: "staff-1", staffUserId: "user-1", departmentId: "dept-1" };
  const viewer = (over: Partial<LeaveViewer>): LeaveViewer => ({ userId: "user-9", staffMemberId: null, canRead: false, canCreate: false, canDecide: false, headOfDepartmentIds: [], ...over });
  const owner = viewer({ userId: "user-1", staffMemberId: "staff-1" });
  const head = viewer({ headOfDepartmentIds: ["dept-1"] });
  const reader = viewer({ canRead: true });
  const decider = viewer({ canRead: true, canDecide: true });
  const stranger = viewer({});

  it("a stranger sees nothing; the person, their head and a reader see the leave", () => {
    assert.equal(canViewLeave(stranger, subject), false);
    assert.equal(canViewLeave(viewer({ headOfDepartmentIds: ["dept-2"] }), subject), false);
    for (const who of [owner, head, reader, decider]) assert.equal(canViewLeave(who, subject), true);
  });

  it("a head of service is never the head of someone without a service", () => {
    assert.equal(canViewLeave(head, { ...subject, departmentId: null }), false);
  });

  it("private details are for the person and the deciders only", () => {
    assert.equal(canSeePrivateDetails(owner, subject), true);
    assert.equal(canSeePrivateDetails(decider, subject), true);
    assert.equal(canSeePrivateDetails(head, subject), false);
    assert.equal(canSeePrivateDetails(reader, subject), false);
  });

  it("only the head gives an opinion, and never on their own leave", () => {
    assert.equal(leaveActionRefusal("opinion", "pending", head, subject), null);
    assert.equal(leaveActionRefusal("opinion", "pending", decider, subject), "forbidden");
    assert.equal(leaveActionRefusal("opinion", "approved", head, subject), "not_pending");
    const headOnLeave = viewer({ userId: "user-1", staffMemberId: "staff-1", headOfDepartmentIds: ["dept-1"] });
    assert.equal(leaveActionRefusal("opinion", "pending", headOnLeave, subject), "own_request");
  });

  it("nobody decides their own leave, administrators included", () => {
    const deciderOnLeave = viewer({ userId: "user-1", staffMemberId: "staff-1", canRead: true, canCreate: true, canDecide: true });
    for (const action of ["approve", "reject"] as const) {
      assert.equal(leaveActionRefusal(action, "pending", decider, subject), null);
      assert.equal(leaveActionRefusal(action, "pending", deciderOnLeave, subject), "own_request");
      assert.equal(leaveActionRefusal(action, "pending", head, subject), "forbidden");
      assert.equal(leaveActionRefusal(action, "pending", owner, subject), "forbidden");
      assert.equal(leaveActionRefusal(action, "approved", decider, subject), "not_pending");
    }
    // Linked by the account even when the viewer's staff record was not resolved.
    assert.equal(leaveActionRefusal("approve", "pending", viewer({ userId: "user-1", canDecide: true }), subject), "own_request");
  });

  it("the person withdraws a pending request; only a decider cancels a granted leave", () => {
    assert.equal(leaveActionRefusal("cancel", "pending", owner, subject), null);
    assert.equal(leaveActionRefusal("cancel", "approved", owner, subject), "not_cancellable");
    assert.equal(leaveActionRefusal("cancel", "pending", decider, subject), null);
    assert.equal(leaveActionRefusal("cancel", "approved", decider, subject), null);
    assert.equal(leaveActionRefusal("cancel", "rejected", decider, subject), "not_cancellable");
    assert.equal(leaveActionRefusal("cancel", "cancelled", owner, subject), "not_cancellable");
    assert.equal(leaveActionRefusal("cancel", "pending", head, subject), "forbidden");
    assert.equal(leaveActionRefusal("cancel", "pending", stranger, subject), "forbidden");
  });
});

describe("coverDuring", () => {
  it("counts colleagues on a granted leave on any day of the period", () => {
    const colleagues = [
      { staffMemberId: "a", leaves: [{ startDate: day("2027-02-05"), endDate: day("2027-02-08") }] },
      { staffMemberId: "b", leaves: [{ startDate: day("2027-03-01"), endDate: day("2027-03-08") }] },
      { staffMemberId: "c", leaves: [] },
    ];
    assert.deepEqual(coverDuring(colleagues, day("2027-02-01"), day("2027-02-05")), { colleagues: 3, onLeave: 1, present: 2 });
    assert.deepEqual(coverDuring([], day("2027-02-01"), day("2027-02-05")), { colleagues: 0, onLeave: 0, present: 0 });
  });
});
