import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { exportFilename, parseExportRequest, parseTrendSpan } from "@/lib/analytics/input";

const NOW = new Date("2026-12-15T10:00:00Z");
const valid = { dataset: "morbidity", level: "aggregated", from: "2026-01", to: "2026-06" };

describe("parseExportRequest", () => {
  it("accepts a known dataset, level and period", () => {
    const parsed = parseExportRequest(valid, NOW);
    assert.notEqual(typeof parsed, "string");
    if (typeof parsed === "string") return;
    assert.equal(parsed.dataset, "morbidity");
    assert.equal(parsed.level, "aggregated");
    assert.equal(parsed.period.months.length, 6);
    assert.equal(exportFilename(parsed), "medcare-morbidity-aggregated-2026-01_2026-06.csv");
  });

  it("rejects a body that is not an object", () => {
    for (const body of [null, "morbidity", 3, undefined]) assert.equal(parseExportRequest(body, NOW), "invalid_dataset");
  });

  it("rejects an unknown dataset, including a table or a prototype name", () => {
    for (const dataset of ["patients", "Patient", "", "constructor", "__proto__", 1, null, ["morbidity"]]) {
      assert.equal(parseExportRequest({ ...valid, dataset }, NOW), "invalid_dataset", String(dataset));
    }
  });

  it("rejects an unknown level", () => {
    for (const level of ["raw", "", "DETAILED", null, true]) {
      assert.equal(parseExportRequest({ ...valid, level }, NOW), "invalid_level", String(level));
    }
  });

  it("reports the period errors as they are", () => {
    assert.equal(parseExportRequest({ ...valid, from: "2026-07" }, NOW), "invalid_period");
    assert.equal(parseExportRequest({ ...valid, to: "2027-01" }, NOW), "period_in_future");
    assert.equal(parseExportRequest({ ...valid, from: "2024-01", to: "2026-06" }, NOW), "period_too_long");
  });
});

describe("parseTrendSpan", () => {
  it("defaults to 12 months and accepts 24", () => {
    assert.equal(parseTrendSpan(null), 12);
    assert.equal(parseTrendSpan("12"), 12);
    assert.equal(parseTrendSpan("24"), 24);
  });

  it("rejects anything else", () => {
    for (const value of ["", "6", "36", "12.0", "abc", "-12", "1e1"]) assert.equal(parseTrendSpan(value), "invalid_months", value);
  });
});
