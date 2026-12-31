import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ActivityRow, BillingRow, ConsumptionRow, MorbidityRow } from "@/lib/analytics/datasets";
import { TOP_SERIES, buildTrends, type TrendsInput } from "@/lib/analytics/series";

const at = (iso: string) => new Date(iso);
const MONTHS = ["2026-04", "2026-05", "2026-06"];
const person = { patientId: "p", birthDate: at("1990-03-10T00:00:00Z"), gender: "F" };

const stayRow = (month: string, type: string): ActivityRow => ({
  ...person,
  stayId: "s",
  admissionDate: at(`${month}-10T09:00:00Z`),
  dischargeDate: null,
  type,
  status: "in_progress",
  department: null,
});

const diagnosis = (month: string, icd10Code: string, kind = "principal"): MorbidityRow => ({
  ...person,
  stayId: null,
  recordedAt: at(`${month}-10T09:00:00Z`),
  icd10Code,
  icd10Label: `Label ${icd10Code}`,
  context: "consultation",
  kind,
  isNewCase: true,
  isSuspected: false,
});

const line = (month: string, amount: number, payerAmount = 0, exemptionAmount = 0): BillingRow => ({
  ...person,
  stayId: null,
  createdAt: at(`${month}-10T09:00:00Z`),
  sourceType: "consultation",
  amount,
  payerAmount,
  exemptionAmount,
});

const movement = (month: string, article: string, quantity: number, movementType = "dispensing"): ConsumptionRow => ({
  occurredAt: at(`${month}-10T09:00:00Z`),
  article,
  category: null,
  articleType: null,
  unit: "boîte",
  movementType,
  quantity,
});

const input = (overrides: Partial<TrendsInput>): TrendsInput => ({
  months: MONTHS,
  activity: [],
  morbidity: [],
  billing: [],
  consumption: [],
  includeSensitive: false,
  ...overrides,
});

describe("buildTrends", () => {
  it("gives one value per month, zero where nothing happened", () => {
    const trends = buildTrends(input({ activity: [stayRow("2026-04", "emergency"), stayRow("2026-06", "emergency"), stayRow("2026-06", "emergency")] }));
    assert.deepEqual(trends.months, MONTHS);
    assert.deepEqual(trends.stays, [{ key: "emergency", label: null, values: [1, 0, 2], total: 3 }]);
  });

  it("ignores what falls outside the months", () => {
    const trends = buildTrends(input({ activity: [stayRow("2026-03", "emergency"), stayRow("2026-07", "emergency")] }));
    assert.deepEqual(trends.stays, []);
  });

  it("orders series by total", () => {
    const trends = buildTrends(input({ activity: [stayRow("2026-04", "scheduled"), stayRow("2026-04", "emergency"), stayRow("2026-05", "emergency")] }));
    assert.deepEqual(trends.stays.map((s) => s.key), ["emergency", "scheduled"]);
  });

  it("counts principal diagnoses only, and keeps the most frequent", () => {
    const codes = Array.from({ length: TOP_SERIES + 2 }, (_, i) => `J${String(10 + i)}`);
    const morbidity = [
      ...codes.flatMap((code, i) => Array.from({ length: i + 1 }, () => diagnosis("2026-05", code))),
      diagnosis("2026-05", "I10", "secondary"),
    ];
    const trends = buildTrends(input({ morbidity }));
    assert.equal(trends.diagnoses.length, TOP_SERIES);
    assert.equal(trends.diagnoses[0].key, codes[codes.length - 1]);
    assert.equal(trends.diagnoses[0].label, `Label ${codes[codes.length - 1]}`);
    assert.ok(!trends.diagnoses.some((s) => s.key === "I10" || s.key === codes[0]));
  });

  it("shows sensitive diagnoses to a holder of the HIV right only", () => {
    const morbidity = [diagnosis("2026-05", "B20"), diagnosis("2026-05", "B54")];
    assert.deepEqual(buildTrends(input({ morbidity })).diagnoses.map((s) => s.key), ["B54"]);
    assert.deepEqual(buildTrends(input({ morbidity, includeSensitive: true })).diagnoses.map((s) => s.key).sort(), ["B20", "B54"]);
  });

  it("splits what was billed between payers, exemptions and patients", () => {
    const trends = buildTrends(input({ billing: [line("2026-04", 5000, 3000, 500), line("2026-04", 1000), line("2026-06", 0.1), line("2026-06", 0.2)] }));
    assert.deepEqual(
      trends.billing.map((s) => [s.key, s.values, s.total]),
      [
        ["amount", [6000, 0, 0.3], 6000.3],
        ["payer_amount", [3000, 0, 0], 3000],
        ["exemption_amount", [500, 0, 0], 500],
        ["patient_amount", [2500, 0, 0.3], 2500.3],
      ]
    );
  });

  it("always returns the four billing series", () => {
    assert.deepEqual(buildTrends(input({})).billing.map((s) => s.values), [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });

  it("reads an issue as a positive consumption, net of its cancellation", () => {
    const trends = buildTrends(input({ consumption: [movement("2026-05", "Amoxicilline", -10), movement("2026-05", "Amoxicilline", 2), movement("2026-06", "Amoxicilline", -1.5)] }));
    assert.deepEqual(trends.consumption, [{ key: "Amoxicilline", label: "boîte", values: [0, 8, 1.5], total: 9.5 }]);
  });

  it("does not count receipts, losses or transfers as consumption", () => {
    const consumption = ["receipt", "expired", "damaged", "lost", "adjustment", "transfer_out", "transfer_in", "opening_balance"].map((type) => movement("2026-05", "Amoxicilline", -5, type));
    assert.deepEqual(buildTrends(input({ consumption })).consumption, []);
  });

  it("counts vaccines and internal consumption as issues", () => {
    const consumption = [movement("2026-05", "BCG", -3, "vaccination"), movement("2026-05", "Gants", -4, "consumption")];
    assert.deepEqual(buildTrends(input({ consumption })).consumption.map((s) => [s.key, s.total]), [["Gants", 4], ["BCG", 3]]);
  });
});
