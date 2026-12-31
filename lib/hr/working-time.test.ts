import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adjustRefusal, canViewCounter, counterBalance, exceedsBalance, parseAdjustment, parseHoliday, parseMonth, parseRules, payRows, shiftMinutes,
  summarizeWeeks, totalOf, weeksOfMonth, weekStartOf, type Shift, type WorkTimeRules,
} from "./working-time";

const RULES: WorkTimeRules = { weeklyMinutes: 40 * 60, nightStartMinute: 22 * 60, nightEndMinute: 6 * 60, weekendDays: "sunday", counterStartDate: "2027-01-04" };
const NONE = new Set<string>();
const shift = (date: string, shiftType: string, status = "planned"): Shift => {
  const range: Record<string, [number, number]> = { morning: [420, 900], afternoon: [900, 1380], night: [1380, 420], on_call: [0, 1439], off: [0, 0] };
  return { date, shiftType, status, startMinute: range[shiftType][0], endMinute: range[shiftType][1] };
};

test("weeks run from Monday to Sunday", () => {
  assert.equal(weekStartOf("2027-01-04"), "2027-01-04"); // a Monday
  assert.equal(weekStartOf("2027-01-10"), "2027-01-04"); // the Sunday after
  assert.equal(weekStartOf("2027-01-11"), "2027-01-11");
});

test("a month is the whole weeks that end in it", () => {
  // January 2027: the 1st is a Friday, Sundays are the 3rd, 10th, 17th, 24th and 31st.
  assert.deepEqual(weeksOfMonth("2027-01"), { from: "2026-12-28", to: "2027-01-31", weeks: ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"] });
  // February starts where January stopped: no week is counted twice, none is lost.
  assert.equal(weeksOfMonth("2027-02")?.from, "2027-02-01");
  assert.equal(weeksOfMonth("2027-02")?.to, "2027-02-28");
  assert.equal(weeksOfMonth("2027-13"), null);
  assert.equal(parseMonth("2027-1"), null);
  assert.equal(parseMonth("2027-01"), "2027-01");
});

test("a day shift has no night, weekend nor holiday time on an ordinary day", () => {
  assert.deepEqual(shiftMinutes(shift("2027-01-05", "morning"), RULES, NONE), { worked: 480, night: 0, weekend: 0, holiday: 0 });
});

test("the afternoon shift ends one hour into the night window", () => {
  assert.deepEqual(shiftMinutes(shift("2027-01-05", "afternoon"), RULES, NONE), { worked: 480, night: 60, weekend: 0, holiday: 0 });
});

test("a night shift is split at midnight: night hours, and each day's own nature", () => {
  // Tuesday 23:00 → Wednesday 07:00: seven of the eight hours are in the 22:00–06:00 window.
  assert.deepEqual(shiftMinutes(shift("2027-01-05", "night"), RULES, NONE), { worked: 480, night: 420, weekend: 0, holiday: 0 });
  // Saturday night: only the seven hours after midnight fall on Sunday.
  assert.equal(shiftMinutes(shift("2027-01-09", "night"), RULES, NONE).weekend, 420);
  // Sunday night: only the hour before midnight is weekend.
  assert.equal(shiftMinutes(shift("2027-01-10", "night"), RULES, NONE).weekend, 60);
  // With Saturday counted too, the whole Saturday night is weekend.
  assert.equal(shiftMinutes(shift("2027-01-09", "night"), { ...RULES, weekendDays: "saturday_sunday" }, NONE).weekend, 480);
  // The day after is a public holiday.
  assert.equal(shiftMinutes(shift("2027-01-05", "night"), RULES, new Set(["2027-01-06"])).holiday, 420);
});

test("a night window that does not span midnight", () => {
  const rules = { ...RULES, nightStartMinute: 0, nightEndMinute: 5 * 60 };
  assert.equal(shiftMinutes(shift("2027-01-05", "night"), rules, NONE).night, 300);
  assert.equal(shiftMinutes(shift("2027-01-05", "afternoon"), rules, NONE).night, 0);
});

test("absent, replaced, rest and on-call shifts are not hours worked", () => {
  for (const s of [shift("2027-01-05", "morning", "absent"), shift("2027-01-05", "morning", "replaced"), shift("2027-01-05", "off"), shift("2027-01-05", "on_call")]) {
    assert.equal(shiftMinutes(s, RULES, NONE).worked, 0);
  }
});

test("a week: overtime above the weekly time, absences and on-call counted apart", () => {
  const days = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"];
  const shifts = [...days.map((d) => shift(d, "morning")), shift("2027-01-10", "on_call"), shift("2027-01-10", "off"), shift("2027-01-06", "afternoon", "absent")];
  const [week] = summarizeWeeks(shifts, RULES, NONE, RULES.weeklyMinutes, "2027-01-31");
  assert.deepEqual(week, { weekStart: "2027-01-04", worked: 2880, night: 0, weekend: 0, holiday: 0, overtime: 480, onCallDays: 1, absences: 1, plannedShifts: 0 });
  // The same week for someone at 24 hours a week.
  assert.equal(summarizeWeeks(shifts, RULES, NONE, 24 * 60, "2027-01-31")[0].overtime, 1440);
});

test("a short week owes nothing, and does not offset another week's overtime", () => {
  const long = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"].map((d) => shift(d, "morning"));
  const short = [shift("2027-01-11", "morning")];
  const weeks = summarizeWeeks([...short, ...long], RULES, NONE, RULES.weeklyMinutes, "2027-01-31");
  assert.deepEqual(weeks.map((w) => [w.weekStart, w.overtime]), [["2027-01-04", 480], ["2027-01-11", 0]]);
  assert.equal(totalOf(weeks).overtime, 480);
  assert.equal(totalOf(weeks).worked, 3360);
});

test("shifts after today are planned, not worked", () => {
  const [week] = summarizeWeeks([shift("2027-01-04", "morning"), shift("2027-01-05", "morning"), shift("2027-01-06", "morning", "absent")], RULES, NONE, RULES.weeklyMinutes, "2027-01-04");
  assert.equal(week.worked, 480);
  assert.equal(week.plannedShifts, 2);
  assert.equal(week.absences, 0);
});

test("counter: overtime, less rest and pay, plus corrections; cancelled ones ignored", () => {
  assert.equal(counterBalance(600, []), 600);
  assert.equal(counterBalance(600, [{ kind: "recovery", minutes: 240, cancelled: false }, { kind: "payment", minutes: 120, cancelled: false }]), 240);
  assert.equal(counterBalance(600, [{ kind: "correction", minutes: -60, cancelled: false }, { kind: "correction", minutes: 30, cancelled: false }]), 570);
  assert.equal(counterBalance(600, [{ kind: "recovery", minutes: 240, cancelled: true }]), 600);
  assert.equal(exceedsBalance({ kind: "recovery", minutes: 601 }, 600), true);
  assert.equal(exceedsBalance({ kind: "payment", minutes: 600 }, 600), false);
  assert.equal(exceedsBalance({ kind: "correction", minutes: 6000 }, 0), false);
});

test("rules: half hours, a real night window, a counter that starts on a Monday", () => {
  const parsed = parseRules({ weeklyHours: 37.5, nightStart: "21:00", nightEnd: "05:00", weekendDays: "saturday_sunday", counterStartDate: "2027-01-07" });
  assert.deepEqual(parsed, { ok: true, value: { weeklyMinutes: 2250, nightStartMinute: 1260, nightEndMinute: 300, weekendDays: "saturday_sunday", counterStartDate: "2027-01-04" } });
  const base = { weeklyHours: 40, nightStart: "22:00", nightEnd: "06:00", weekendDays: "sunday", counterStartDate: "2027-01-04" };
  assert.deepEqual(parseRules({ ...base, weeklyHours: 40.2 }), { ok: false, error: "invalid_weekly_hours" });
  assert.deepEqual(parseRules({ ...base, weeklyHours: 0 }), { ok: false, error: "invalid_weekly_hours" });
  assert.deepEqual(parseRules({ ...base, weeklyHours: "40" }), { ok: false, error: "invalid_weekly_hours" });
  assert.deepEqual(parseRules({ ...base, nightEnd: "22:00" }), { ok: false, error: "invalid_night_window" });
  assert.deepEqual(parseRules({ ...base, nightStart: "25:00" }), { ok: false, error: "invalid_night_window" });
  assert.deepEqual(parseRules({ ...base, weekendDays: "friday" }), { ok: false, error: "invalid_weekend_days" });
  assert.deepEqual(parseRules({ ...base, counterStartDate: "2027-02-30" }), { ok: false, error: "invalid_counter_start" });
});

test("adjustment: positive unless a correction, dated within the counter, a correction explains itself", () => {
  const rules = { counterStartDate: "2027-01-04" };
  assert.deepEqual(parseAdjustment({ kind: "recovery", hours: 4, date: "2027-01-20" }, rules, "2027-01-31"), { ok: true, value: { kind: "recovery", minutes: 240, date: "2027-01-20", note: null } });
  assert.deepEqual(parseAdjustment({ kind: "correction", hours: -1.5, date: "2027-01-20", note: " Erreur de planning " }, rules, "2027-01-31"), { ok: true, value: { kind: "correction", minutes: -90, date: "2027-01-20", note: "Erreur de planning" } });
  assert.deepEqual(parseAdjustment({ kind: "recovery", hours: -4, date: "2027-01-20" }, rules, "2027-01-31"), { ok: false, error: "invalid_hours" });
  assert.deepEqual(parseAdjustment({ kind: "payment", hours: 0, date: "2027-01-20" }, rules, "2027-01-31"), { ok: false, error: "invalid_hours" });
  assert.deepEqual(parseAdjustment({ kind: "payment", hours: 1.2, date: "2027-01-20" }, rules, "2027-01-31"), { ok: false, error: "invalid_hours" });
  assert.deepEqual(parseAdjustment({ kind: "correction", hours: 2, date: "2027-01-20" }, rules, "2027-01-31"), { ok: false, error: "note_required" });
  assert.deepEqual(parseAdjustment({ kind: "recovery", hours: 2, date: "2027-01-03" }, rules, "2027-01-31"), { ok: false, error: "invalid_date" });
  assert.deepEqual(parseAdjustment({ kind: "recovery", hours: 2, date: "2027-02-01" }, rules, "2027-01-31"), { ok: false, error: "invalid_date" });
  assert.deepEqual(parseAdjustment({ kind: "bonus", hours: 2, date: "2027-01-20" }, rules, "2027-01-31"), { ok: false, error: "invalid_kind" });
});

test("holiday: a real date and a name", () => {
  assert.deepEqual(parseHoliday({ date: "2027-05-20", name: " Fête nationale " }), { ok: true, value: { date: "2027-05-20", name: "Fête nationale" } });
  assert.deepEqual(parseHoliday({ date: "2027-02-29", name: "Jour" }), { ok: false, error: "invalid_date" });
  assert.deepEqual(parseHoliday({ date: "2027-05-20", name: "" }), { ok: false, error: "invalid_name" });
});

test("rights: one's own counter is readable, never adjustable by oneself", () => {
  const agent = { userId: "a", canRead: false, canUpdate: false };
  const manager = { userId: "m", canRead: true, canUpdate: true };
  assert.equal(canViewCounter(agent, "a"), true);
  assert.equal(canViewCounter(agent, "b"), false);
  assert.equal(canViewCounter(manager, "b"), true);
  assert.equal(adjustRefusal(agent, "b"), "forbidden");
  assert.equal(adjustRefusal(manager, "m"), "own_counter");
  assert.equal(adjustRefusal(manager, "b"), null);
  assert.equal(adjustRefusal({ ...manager, canUpdate: false }, "b"), "forbidden");
});

test("pay export: one header line, hours as decimal numbers", () => {
  const totals = { worked: 2910, night: 420, weekend: 0, holiday: 0, overtime: 510, onCallDays: 1, absences: 0, plannedShifts: 0 };
  const rows = payRows([{ matricule: "A-12", fullName: "Ngo Marie", cadre: "Infirmier", weeklyMinutes: 2400, totals, leaveDays: 2, recoveryMinutes: 240, paymentMinutes: 0, balance: 270 }], "fr");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, rows[1].length);
  assert.deepEqual(rows[1], ["A-12", "Ngo Marie", "Infirmier", 40, 48.5, 7, 0, 0, 8.5, 1, 0, 2, 4, 0, 4.5]);
  assert.equal(payRows([], "en")[0][0], "Staff number");
});
