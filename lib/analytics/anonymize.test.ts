import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EXPORT_AGE_BANDS, exportAgeBand, isSensitiveIcd10, isSmallCell, pseudonym } from "@/lib/analytics/anonymize";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 8);
const ID = "3f2b8c1e-6d4a-4f0b-9c1d-2a7e5b8f0c11";

describe("pseudonym", () => {
  it("is stable for a key, so a patient can be followed across exports", () => {
    assert.equal(pseudonym(KEY, "patient", ID), pseudonym(KEY, "patient", ID));
  });

  it("changes with the key: two facilities, or a rotated key, cannot be joined", () => {
    assert.notEqual(pseudonym(KEY, "patient", ID), pseudonym(OTHER_KEY, "patient", ID));
  });

  it("differs between a patient and a stay with the same id", () => {
    assert.notEqual(pseudonym(KEY, "patient", ID).slice(2), pseudonym(KEY, "stay", ID).slice(2));
  });

  it("carries no part of the id", () => {
    const value = pseudonym(KEY, "patient", ID);
    assert.match(value, /^P-[0-9a-f]{16}$/);
    for (const part of ID.split("-")) assert.ok(!value.includes(part), part);
  });
});

describe("exportAgeBand", () => {
  it("covers every age without gap or overlap", () => {
    EXPORT_AGE_BANDS.forEach((band, i) => {
      assert.equal(band.fromMonths, i === 0 ? 0 : EXPORT_AGE_BANDS[i - 1].toMonths);
    });
    assert.equal(EXPORT_AGE_BANDS[EXPORT_AGE_BANDS.length - 1].toMonths, null);
  });

  it("takes the age at the event, and switches on the birthday", () => {
    assert.equal(exportAgeBand(d("2026-01-15"), d("2026-06-01")), "0-11m");
    assert.equal(exportAgeBand(d("2021-06-02"), d("2026-06-01")), "1-4y");
    assert.equal(exportAgeBand(d("2021-06-01"), d("2026-06-01")), "5-14y");
    assert.equal(exportAgeBand(d("1961-06-01"), d("2026-06-01")), "65y+");
    assert.equal(exportAgeBand(d("1900-01-01"), d("2026-06-01")), "65y+");
  });
});

describe("isSensitiveIcd10", () => {
  it("flags HIV, viral hepatitis and STI codes, however they are typed", () => {
    for (const code of ["B20", "B24", "b20.1", " B22.7 ", "Z21", "R75", "O98.7", "B16.9", "B18.1", "B19", "A50", "A53.9", "A54", "A64", "Z20.6", "Z11.4", "Z22.5"]) {
      assert.equal(isSensitiveIcd10(code), true, code);
    }
  });

  it("leaves the neighbouring codes alone", () => {
    for (const code of ["B14", "B25", "A49", "A65", "B50.9", "A09", "Z20.1", "Z22.3", "O98.0", "O98.8", "R76", "Z20", "I10", ""]) {
      assert.equal(isSensitiveIcd10(code), false, code);
    }
  });
});

describe("isSmallCell", () => {
  it("hides 1 to 4, not 0 and not 5", () => {
    assert.deepEqual([0, 1, 4, 5, 60].map(isSmallCell), [false, true, true, false, false]);
  });
});
