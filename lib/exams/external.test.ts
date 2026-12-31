import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { externalPrescriberLabel, parseExternalOrigin } from "@/lib/exams/external";

describe("parseExternalOrigin", () => {
  it("is an internal exam when nothing is sent", () => {
    assert.deepEqual(parseExternalOrigin(undefined, true), { ok: true, value: null });
    assert.deepEqual(parseExternalOrigin(null, false), { ok: true, value: null });
  });

  it("keeps the outside prescriber and the facility, trimmed", () => {
    assert.deepEqual(parseExternalOrigin({ prescriber: "  Dr  Ngono ", facility: " CMA de Bafia " }, false), {
      ok: true,
      value: { externalPrescriber: "Dr Ngono", externalFacility: "CMA de Bafia" },
    });
  });

  it("accepts a prescriber without a facility", () => {
    for (const facility of [undefined, null, "", "   "]) {
      assert.deepEqual(parseExternalOrigin({ prescriber: "Dr Ngono", facility }, false), {
        ok: true,
        value: { externalPrescriber: "Dr Ngono", externalFacility: null },
      });
    }
  });

  it("requires the prescriber's name", () => {
    assert.deepEqual(parseExternalOrigin({ prescriber: "   " }, false), { ok: false, error: "external_prescriber_required" });
  });

  it("refuses an external exam tied to a stay", () => {
    assert.deepEqual(parseExternalOrigin({ prescriber: "Dr Ngono" }, true), { ok: false, error: "external_with_stay" });
  });

  it("refuses what is not the expected shape", () => {
    for (const raw of ["Dr Ngono", 3, true, [], ["Dr Ngono"], {}, { prescriber: 3 }, { prescriber: "Dr", facility: 4 }, { prescriber: "Dr", facility: {} }]) {
      assert.deepEqual(parseExternalOrigin(raw, false), { ok: false, error: "invalid_external" }, JSON.stringify(raw));
    }
  });

  it("refuses a name or a facility longer than the column", () => {
    assert.equal(parseExternalOrigin({ prescriber: "a".repeat(150) }, false).ok, true);
    assert.deepEqual(parseExternalOrigin({ prescriber: "a".repeat(151) }, false), { ok: false, error: "external_too_long" });
    assert.deepEqual(parseExternalOrigin({ prescriber: "Dr", facility: "a".repeat(151) }, false), { ok: false, error: "external_too_long" });
  });
});

describe("externalPrescriberLabel", () => {
  it("is null for an internal exam", () => {
    assert.equal(externalPrescriberLabel({ externalPrescriber: null, externalFacility: null }), null);
    assert.equal(externalPrescriberLabel({ externalPrescriber: null, externalFacility: "CMA" }), null);
  });

  it("names the prescriber, with the facility when known", () => {
    assert.equal(externalPrescriberLabel({ externalPrescriber: "Dr Ngono", externalFacility: null }), "Dr Ngono");
    assert.equal(externalPrescriberLabel({ externalPrescriber: "Dr Ngono", externalFacility: "CMA de Bafia" }), "Dr Ngono (CMA de Bafia)");
  });
});
