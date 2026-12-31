import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findOverlaps, parseIcd10Ranges } from "@/lib/diagnoses/icd10-ranges";
import { buildMapeRows, type MapeDiagnosis, type MapeRubric } from "@/lib/reports/mape";
import { DEFAULT_MAPE_RUBRICS } from "@/lib/reports/mape-default";

const dx = (patientId: string, icd10Code: string, over: Partial<MapeDiagnosis> = {}): MapeDiagnosis => ({
  patientId,
  context: "consultation",
  icd10Code,
  isNewCase: true,
  isSuspected: false,
  ...over,
});
const rowOf = (diagnoses: MapeDiagnosis[], label: string, rubrics: readonly MapeRubric[] = DEFAULT_MAPE_RUBRICS) => {
  const row = buildMapeRows(rubrics, diagnoses).find((r) => r.label === label);
  assert.ok(row, label);
  return { cases: row.cases, suspected: row.suspected, deaths: row.deaths };
};

describe("default surveillance list", () => {
  it("only uses valid ICD-10 ranges, unique codes, and no category in two active rows", () => {
    for (const r of DEFAULT_MAPE_RUBRICS) assert.ok(parseIcd10Ranges(r.icd10Ranges).ok, r.code);
    assert.equal(new Set(DEFAULT_MAPE_RUBRICS.map((r) => r.code)).size, DEFAULT_MAPE_RUBRICS.length);
    assert.deepEqual(findOverlaps(DEFAULT_MAPE_RUBRICS), []);
  });

  it("keeps the free rows inactive and out of the sheet", () => {
    const free = DEFAULT_MAPE_RUBRICS.filter((r) => !r.isActive);
    assert.equal(free.length, 5);
    assert.ok(free.every((r) => r.icd10Ranges === ""));
    assert.equal(buildMapeRows(DEFAULT_MAPE_RUBRICS, []).length, DEFAULT_MAPE_RUBRICS.length - 5);
  });
});

describe("weekly surveillance counts", () => {
  it("lists every active disease, at zero when nothing was coded", () => {
    const rows = buildMapeRows(DEFAULT_MAPE_RUBRICS, []);
    assert.equal(rows[0].label, "Choléra");
    assert.ok(rows.every((r) => r.cases === 0 && r.suspected === 0 && r.deaths === 0));
  });

  it("counts a patient once, whatever the number of diagnoses of the disease", () => {
    const diagnoses = [dx("a", "A00"), dx("a", "A00.9", { context: "discharge" }), dx("b", "A00")];
    assert.deepEqual(rowOf(diagnoses, "Choléra"), { cases: 2, suspected: 0, deaths: 0 });
  });

  it("counts a case as suspected only while none of its diagnoses is confirmed", () => {
    const diagnoses = [dx("a", "B05", { isSuspected: true }), dx("b", "B05", { isSuspected: true }), dx("b", "B05", { context: "discharge" })];
    assert.deepEqual(rowOf(diagnoses, "Rougeole"), { cases: 2, suspected: 1, deaths: 0 });
  });

  it("leaves out the follow-up of a known condition", () => {
    assert.deepEqual(rowOf([dx("a", "B54", { isNewCase: false })], "Paludisme"), { cases: 0, suspected: 0, deaths: 0 });
  });

  it("counts a coded cause of death as a death, not as a case", () => {
    const diagnoses = [dx("a", "A39", { context: "death", isNewCase: false }), dx("b", "G00"), dx("b", "G00", { context: "death" })];
    assert.deepEqual(rowOf(diagnoses, "Méningite"), { cases: 1, suspected: 0, deaths: 2 });
  });

  it("ignores codes outside the list and rows turned off", () => {
    assert.ok(buildMapeRows(DEFAULT_MAPE_RUBRICS, [dx("a", "I10")]).every((r) => r.cases === 0));
    const off = DEFAULT_MAPE_RUBRICS.map((r) => (r.label === "Choléra" ? { ...r, isActive: false } : r));
    assert.equal(buildMapeRows(off, [dx("a", "A00")]).some((r) => r.label === "Choléra"), false);
  });

  it("follows the order and the codes set by the facility", () => {
    const rubrics: MapeRubric[] = [
      { code: "x2", label: "Coqueluche", icd10Ranges: "A37", order: 2, isActive: true },
      { code: "x1", label: "Diphtérie", icd10Ranges: "A36", order: 1, isActive: true },
    ];
    const rows = buildMapeRows(rubrics, [dx("a", "A37")]);
    assert.deepEqual(rows.map((r) => [r.label, r.cases]), [["Diphtérie", 0], ["Coqueluche", 1]]);
  });
});
