import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ageInYears, isMoreSevere, newsPoints, suggestTriage, type TriageVitals } from "./suggest";

const NORMAL: TriageVitals = { systolic: 120, pulse: 75, temperature: 37, spo2: 98 };
const vitals = (over: Partial<TriageVitals>): TriageVitals => ({ ...NORMAL, ...over });

describe("newsPoints follows the NEWS2 chart at every band edge", () => {
  const cases: [Parameters<typeof newsPoints>[0], [number, number][]][] = [
    ["spo2", [[91, 3], [92, 2], [93, 2], [94, 1], [95, 1], [96, 0], [100, 0]]],
    ["systolic", [[90, 3], [91, 2], [100, 2], [101, 1], [110, 1], [111, 0], [219, 0], [220, 3]]],
    ["pulse", [[40, 3], [41, 1], [50, 1], [51, 0], [90, 0], [91, 1], [110, 1], [111, 2], [130, 2], [131, 3]]],
    ["temperature", [[35.0, 3], [35.1, 1], [36.0, 1], [36.1, 0], [38.0, 0], [38.1, 1], [39.0, 1], [39.1, 2]]],
  ];
  for (const [parameter, edges] of cases) {
    it(parameter, () => {
      for (const [value, points] of edges) assert.equal(newsPoints(parameter, value), points, `${parameter} ${value}`);
    });
  }
});

describe("suggestTriage", () => {
  it("says nothing on reassuring vital signs", () => {
    assert.equal(suggestTriage(NORMAL, 40), null);
  });

  it("says nothing below the triggers, even with several mild deviations", () => {
    // 1 + 1 + 2 = 4, no parameter at 3.
    assert.equal(suggestTriage(vitals({ pulse: 100, spo2: 95, temperature: 39.5 }), 40), null);
  });

  it("one parameter at 3 suggests at least urgent", () => {
    const suggestion = suggestTriage(vitals({ spo2: 90 }), 40);
    assert.equal(suggestion?.acuity, "urgent");
    assert.deepEqual(suggestion?.reasons, [{ parameter: "spo2", value: 90, points: 3 }]);
  });

  it("an aggregate of 5 or 6 suggests at least emergent", () => {
    assert.equal(suggestTriage(vitals({ spo2: 90, pulse: 115 }), 40)?.acuity, "emergent");
    assert.equal(suggestTriage(vitals({ spo2: 90, systolic: 85 }), 40)?.score, 6);
  });

  it("an aggregate of 7 or more suggests resuscitation, worst reason first", () => {
    const suggestion = suggestTriage({ spo2: 88, systolic: 85, pulse: 105, temperature: 37 }, 40);
    assert.equal(suggestion?.acuity, "resuscitation");
    assert.equal(suggestion?.score, 7);
    assert.equal(suggestion?.reasons.at(-1)?.parameter, "pulse");
  });

  it("ignores missing, zero and non-numeric values", () => {
    assert.equal(suggestTriage({ systolic: null, pulse: 0, temperature: Number.NaN, spo2: null }, 40), null);
    assert.equal(suggestTriage({ systolic: null, pulse: null, temperature: null, spo2: 90 }, 40)?.acuity, "urgent");
  });

  it("never suggests for a child or an unknown age", () => {
    const critical = { spo2: 85, systolic: 80, pulse: 140, temperature: 34 };
    assert.equal(suggestTriage(critical, 15), null);
    assert.equal(suggestTriage(critical, null), null);
    assert.equal(suggestTriage(critical, 16)?.acuity, "resuscitation");
  });
});

describe("helpers", () => {
  it("ageInYears counts completed years", () => {
    const birth = new Date("2011-01-05T00:00:00.000Z");
    assert.equal(ageInYears(birth, new Date("2027-01-04T12:00:00.000Z")), 15);
    assert.equal(ageInYears(birth, new Date("2027-01-05T00:00:00.000Z")), 16);
  });

  it("a suggestion only matters above the chosen level", () => {
    assert.equal(isMoreSevere("urgent", null), true);
    assert.equal(isMoreSevere("urgent", "less_urgent"), true);
    assert.equal(isMoreSevere("urgent", "urgent"), false);
    assert.equal(isMoreSevere("urgent", "resuscitation"), false);
  });
});
