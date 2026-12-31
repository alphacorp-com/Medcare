import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWeekPeriod, previousWeekPeriod, weekPeriodOf } from "./week";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const range = (period: string) => {
  const r = parseWeekPeriod(period);
  return r && [r.start.toISOString().slice(0, 10), r.end.toISOString().slice(0, 10)];
};

test("a week runs from Monday to the next Monday", () => {
  assert.deepEqual(range("2026W52"), ["2026-12-21", "2026-12-28"]);
  assert.deepEqual(range("2026W01"), ["2025-12-29", "2026-01-05"]);
  assert.deepEqual(range("2026W53"), ["2026-12-28", "2027-01-04"]);
  assert.deepEqual(range("2027W01"), ["2027-01-04", "2027-01-11"]);
});

test("a week that does not exist is refused", () => {
  for (const bad of ["2025W53", "2026W00", "2026W54", "2026W1", "202612", "2026-W52", "1999W10", "2101W10", "", null, 202652]) {
    assert.equal(parseWeekPeriod(bad), null, String(bad));
  }
});

test("a day belongs to the ISO week, whose year may differ around New Year", () => {
  assert.equal(weekPeriodOf(day("2026-12-27")), "2026W52");
  assert.equal(weekPeriodOf(day("2026-12-28")), "2026W53");
  assert.equal(weekPeriodOf(day("2027-01-03")), "2026W53");
  assert.equal(weekPeriodOf(day("2027-01-04")), "2027W01");
  assert.equal(weekPeriodOf(day("2025-12-29")), "2026W01");
  assert.equal(weekPeriodOf(new Date("2026-06-07T23:59:59Z")), "2026W23");
});

test("every day of a week maps back to it", () => {
  for (const period of ["2024W01", "2024W52", "2026W53", "2027W01", "2032W53"]) {
    const { start, end } = parseWeekPeriod(period)!;
    for (let t = start.getTime(); t < end.getTime(); t += 6 * 60 * 60 * 1000) assert.equal(weekPeriodOf(new Date(t)), period);
  }
});

test("the default week is the last one that is over", () => {
  assert.equal(previousWeekPeriod(day("2026-12-31")), "2026W52");
  assert.equal(previousWeekPeriod(day("2027-01-04")), "2026W53");
});
