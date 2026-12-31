import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_PERIOD_MONTHS, isInPeriod, lastMonths, monthKeyOf, parsePeriod, queryBounds } from "@/lib/analytics/period";

const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-15T10:00:00Z");

describe("monthKeyOf", () => {
  it("uses the facility's time zone (UTC+1), not UTC", () => {
    // 23:30 UTC on 31 May is already 1 June in Douala.
    assert.equal(monthKeyOf(at("2026-05-31T23:30:00Z")), "2026-06");
    assert.equal(monthKeyOf(at("2026-05-31T22:30:00Z")), "2026-05");
  });
});

describe("parsePeriod", () => {
  it("lists every month of the period, across a year end", () => {
    assert.deepEqual(parsePeriod("2025-11", "2026-02", NOW), {
      from: "2025-11",
      to: "2026-02",
      months: ["2025-11", "2025-12", "2026-01", "2026-02"],
    });
  });

  it("accepts a single month, including the current one", () => {
    assert.deepEqual(parsePeriod("2026-12", "2026-12", NOW), { from: "2026-12", to: "2026-12", months: ["2026-12"] });
  });

  it("rejects anything that is not two ordered months", () => {
    for (const [from, to] of [
      ["2026-13", "2026-12"],
      ["2026-1", "2026-12"],
      ["2026-01-01", "2026-12"],
      [null, "2026-12"],
      [202601, "2026-12"],
      ["2026-06", "2026-05"],
      ["2026-01' OR 1=1", "2026-12"],
    ]) {
      assert.equal(parsePeriod(from, to, NOW), "invalid_period", `${String(from)} → ${String(to)}`);
    }
  });

  it("rejects a month that has not started", () => {
    assert.equal(parsePeriod("2026-12", "2027-01", NOW), "period_in_future");
  });

  it("caps the length", () => {
    assert.equal(MAX_PERIOD_MONTHS, 24);
    assert.notEqual(typeof parsePeriod("2025-01", "2026-12", NOW), "string");
    assert.equal(parsePeriod("2024-12", "2026-12", NOW), "period_too_long");
  });
});

describe("lastMonths", () => {
  it("ends with the current month", () => {
    assert.deepEqual(lastMonths(3, NOW).months, ["2026-10", "2026-11", "2026-12"]);
    assert.deepEqual(lastMonths(2, at("2026-01-10T10:00:00Z")).months, ["2025-12", "2026-01"]);
  });
});

describe("queryBounds and isInPeriod", () => {
  const period = parsePeriod("2026-05", "2026-06", NOW);
  assert.notEqual(typeof period, "string");
  if (typeof period === "string") return;

  it("bounds contain every instant of the period", () => {
    const { gte, lt } = queryBounds(period);
    for (const iso of ["2026-04-30T23:00:00Z", "2026-06-30T22:59:59Z"]) {
      assert.ok(at(iso) >= gte && at(iso) < lt, iso);
      assert.ok(isInPeriod(period, at(iso)), iso);
    }
  });

  it("the month, not the bounds, decides what is in the period", () => {
    const { gte, lt } = queryBounds(period);
    // Inside the margin of the bounds, but in April and July for the facility.
    for (const iso of ["2026-04-30T22:59:59Z", "2026-06-30T23:00:00Z"]) {
      assert.ok(at(iso) >= gte && at(iso) < lt, iso);
      assert.equal(isInPeriod(period, at(iso)), false, iso);
    }
  });
});
