import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pseudonym } from "@/lib/analytics/anonymize";
import {
  COLUMNS,
  DATASET_IDS,
  EXPORT_LEVELS,
  buildExportTable,
  type ActivityRow,
  type BillingRow,
  type ConsumptionRow,
  type ExportContext,
  type MorbidityRow,
} from "@/lib/analytics/datasets";

const at = (iso: string) => new Date(iso);
const KEY = Buffer.alloc(32, 7);
const context = (includeSensitiveAggregates = false): ExportContext => ({ key: KEY, includeSensitiveAggregates });

const patient = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const stay = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
// Adults born the same day: one age band, so a test controls its cells.
const adult = (n: number) => ({ patientId: patient(n), birthDate: at("1990-03-10T00:00:00Z"), gender: "F" });

const activityRow = (n: number, overrides: Partial<ActivityRow> = {}): ActivityRow => ({
  ...adult(n),
  stayId: stay(n),
  admissionDate: at("2026-05-10T09:00:00Z"),
  dischargeDate: at("2026-05-13T08:00:00Z"),
  type: "emergency",
  status: "discharged",
  department: "Médecine",
  ...overrides,
});

const morbidityRow = (n: number, icd10Code: string, overrides: Partial<MorbidityRow> = {}): MorbidityRow => ({
  ...adult(n),
  stayId: stay(n),
  recordedAt: at("2026-05-10T09:00:00Z"),
  icd10Code,
  icd10Label: `Label ${icd10Code}`,
  context: "consultation",
  kind: "principal",
  isNewCase: true,
  isSuspected: false,
  ...overrides,
});

const billingRow = (n: number, overrides: Partial<BillingRow> = {}): BillingRow => ({
  ...adult(n),
  stayId: stay(n),
  createdAt: at("2026-05-10T09:00:00Z"),
  sourceType: "consultation",
  amount: 5000,
  payerAmount: 3000,
  exemptionAmount: 500,
  ...overrides,
});

const consumptionRow = (overrides: Partial<ConsumptionRow> = {}): ConsumptionRow => ({
  occurredAt: at("2026-05-10T09:00:00Z"),
  article: "Paracétamol 500 mg",
  category: "Antalgique",
  articleType: "medication",
  unit: "comprimé",
  movementType: "dispensing",
  quantity: -10,
  ...overrides,
});

const range = (count: number, from = 1) => Array.from({ length: count }, (_, i) => from + i);
const column = (table: { header: string[]; rows: (string | number | null)[][] }, name: string) => {
  const index = table.header.indexOf(name);
  assert.notEqual(index, -1, `column ${name}`);
  return table.rows.map((row) => row[index]);
};

describe("export tables: shape", () => {
  it("every dataset and level has the declared header, and rows of that width", () => {
    const inputs = {
      activity: { dataset: "activity", rows: [activityRow(1)] },
      morbidity: { dataset: "morbidity", rows: [morbidityRow(1, "B54")] },
      billing: { dataset: "billing", rows: [billingRow(1)] },
      consumption: { dataset: "consumption", rows: [consumptionRow()] },
    } as const;
    for (const dataset of DATASET_IDS) {
      for (const level of EXPORT_LEVELS) {
        const table = buildExportTable(inputs[dataset], level, context());
        assert.deepEqual(table.header, COLUMNS[dataset][level], `${dataset}/${level}`);
        assert.equal(table.rows.length, 1, `${dataset}/${level}`);
        assert.equal(table.rows[0].length, table.header.length, `${dataset}/${level}`);
      }
    }
  });

  it("an empty period gives a header and no row", () => {
    const table = buildExportTable({ dataset: "billing", rows: [] }, "aggregated", context());
    assert.deepEqual(table.rows, []);
    assert.equal(table.suppressedCells, 0);
  });
});

describe("export tables: nothing identifying leaves", () => {
  it("a detailed export holds pseudonyms, never an id or a birth date", () => {
    const tables = [
      buildExportTable({ dataset: "activity", rows: [activityRow(1)] }, "detailed", context()),
      buildExportTable({ dataset: "morbidity", rows: [morbidityRow(1, "B54")] }, "detailed", context()),
      buildExportTable({ dataset: "billing", rows: [billingRow(1)] }, "detailed", context()),
    ];
    for (const table of tables) {
      const text = JSON.stringify(table.rows);
      assert.ok(!text.includes(patient(1)), "patient id");
      assert.ok(!text.includes(stay(1)), "stay id");
      assert.ok(!text.includes("1990"), "birth year");
      assert.deepEqual(column(table, "patient_pseudonym"), [pseudonym(KEY, "patient", patient(1))]);
      assert.deepEqual(column(table, "stay_pseudonym"), [pseudonym(KEY, "stay", stay(1))]);
      assert.deepEqual(column(table, "age_band"), ["25-49y"]);
    }
  });

  it("the same patient keeps one pseudonym across datasets, so they can be joined", () => {
    const activity = buildExportTable({ dataset: "activity", rows: [activityRow(1)] }, "detailed", context());
    const billing = buildExportTable({ dataset: "billing", rows: [billingRow(1)] }, "detailed", context());
    assert.deepEqual(column(activity, "stay_pseudonym"), column(billing, "stay_pseudonym"));
  });

  it("a detailed export gives the month of an event, not its day", () => {
    const table = buildExportTable({ dataset: "activity", rows: [activityRow(1)] }, "detailed", context());
    assert.deepEqual(column(table, "month"), ["2026-05"]);
    assert.ok(!JSON.stringify(table.rows).includes("2026-05-10"));
    assert.deepEqual(column(table, "length_of_stay_days"), [2]);
  });

  it("a stay still open has no length", () => {
    const table = buildExportTable({ dataset: "activity", rows: [activityRow(1, { dischargeDate: null, status: "in_progress" })] }, "detailed", context());
    assert.deepEqual(column(table, "length_of_stay_days"), [null]);
  });
});

describe("export tables: small cells", () => {
  it("hides a cell of fewer than five patients, shows it from five", () => {
    const four = buildExportTable({ dataset: "activity", rows: range(4).map((n) => activityRow(n)) }, "aggregated", context());
    assert.deepEqual(column(four, "stays"), ["<5"]);
    assert.equal(four.suppressedCells, 1);

    const five = buildExportTable({ dataset: "activity", rows: range(5).map((n) => activityRow(n)) }, "aggregated", context());
    assert.deepEqual(column(five, "stays"), [5]);
    assert.equal(five.suppressedCells, 0);
  });

  it("counts patients, not events: six lines of one patient stay hidden", () => {
    const table = buildExportTable({ dataset: "billing", rows: range(6).map(() => billingRow(1)) }, "aggregated", context());
    assert.deepEqual(column(table, "lines"), ["<5"]);
  });

  it("hides the amounts of a hidden cell too", () => {
    const table = buildExportTable({ dataset: "billing", rows: [billingRow(1)] }, "aggregated", context());
    for (const name of ["amount", "payer_amount", "exemption_amount", "patient_amount"]) assert.deepEqual(column(table, name), [null], name);
  });

  it("judges each cell on its own", () => {
    const rows = [...range(5).map((n) => activityRow(n)), activityRow(6, { type: "scheduled" })];
    const table = buildExportTable({ dataset: "activity", rows }, "aggregated", context());
    assert.deepEqual(
      table.rows.map((row) => [row[1], row[4]]),
      [
        ["emergency", 5],
        ["scheduled", "<5"],
      ]
    );
    assert.equal(table.suppressedCells, 1);
  });

  it("does not apply to articles", () => {
    const table = buildExportTable({ dataset: "consumption", rows: [consumptionRow(), consumptionRow({ quantity: -2.5 })] }, "aggregated", context());
    assert.deepEqual(column(table, "movements"), [2]);
    assert.deepEqual(column(table, "quantity"), [-12.5]);
    assert.equal(table.suppressedCells, 0);
  });
});

describe("export tables: amounts", () => {
  it("adds up a visible cell and derives the patient's share", () => {
    const table = buildExportTable({ dataset: "billing", rows: range(5).map((n) => billingRow(n)) }, "aggregated", context());
    assert.deepEqual(table.rows, [["2026-05", "consultation", "25-49y", "F", 5, 25000, 15000, 2500, 7500]]);
  });

  it("an anonymous direct sale has an unknown age and sex, one customer per sale", () => {
    const anonymous = (n: number) => billingRow(n, { patientId: `anonymous-sale:${n}`, birthDate: null, gender: null, stayId: null, sourceType: "pharmacy_dispensation", payerAmount: 0, exemptionAmount: 0 });
    const aggregated = buildExportTable({ dataset: "billing", rows: range(5).map(anonymous) }, "aggregated", context());
    assert.deepEqual(aggregated.rows, [["2026-05", "pharmacy_dispensation", "unknown", "unknown", 5, 25000, 0, 0, 25000]]);
    const detailed = buildExportTable({ dataset: "billing", rows: [anonymous(1), anonymous(2)] }, "detailed", context());
    assert.deepEqual(column(detailed, "age_band"), ["unknown", "unknown"]);
    assert.deepEqual(column(detailed, "sex"), ["unknown", "unknown"]);
    assert.equal(new Set(column(detailed, "patient_pseudonym")).size, 2);
    // Four anonymous sales are four customers: still a small cell.
    assert.equal(buildExportTable({ dataset: "billing", rows: range(4).map(anonymous) }, "aggregated", context()).suppressedCells, 1);
  });

  it("does not drift on decimals", () => {
    const rows = range(5).map((n) => billingRow(n, { amount: 0.1, payerAmount: 0, exemptionAmount: 0 }));
    const table = buildExportTable({ dataset: "billing", rows }, "aggregated", context());
    assert.deepEqual(column(table, "amount"), [0.5]);
  });
});

describe("export tables: sensitive diagnoses", () => {
  const rows = [...range(5).map((n) => morbidityRow(n, "B20")), ...range(5, 6).map((n) => morbidityRow(n, "B54"))];

  it("a detailed export never carries them, even for a holder of the HIV right", () => {
    for (const includeSensitiveAggregates of [false, true]) {
      const table = buildExportTable({ dataset: "morbidity", rows }, "detailed", context(includeSensitiveAggregates));
      assert.deepEqual([...new Set(column(table, "icd10_code"))], ["B54"]);
      assert.equal(table.excludedSensitive, 5);
    }
  });

  it("an aggregated export carries them only for a holder of the HIV right", () => {
    const without = buildExportTable({ dataset: "morbidity", rows }, "aggregated", context(false));
    assert.deepEqual(column(without, "icd10_code"), ["B54"]);
    assert.equal(without.excludedSensitive, 5);

    const withRight = buildExportTable({ dataset: "morbidity", rows }, "aggregated", context(true));
    assert.deepEqual(column(withRight, "icd10_code"), ["B20", "B54"]);
    assert.equal(withRight.excludedSensitive, 0);
  });

  it("small cells still apply to them", () => {
    const table = buildExportTable({ dataset: "morbidity", rows: [morbidityRow(1, "B20")] }, "aggregated", context(true));
    assert.deepEqual(column(table, "diagnoses"), ["<5"]);
  });
});
