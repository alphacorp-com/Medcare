import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SETTINGS_SUGGESTION } from "./accounting-export";
import { parseExportRequest, parseSettings } from "./accounting-input";

describe("parseSettings", () => {
  it("accepts the suggestion as it is", () => {
    const r = parseSettings({ ...SETTINGS_SUGGESTION });
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value, SETTINGS_SUGGESTION);
  });

  it("refuses a missing, blank or malformed account or journal", () => {
    const { supplierAccount: _removed, ...without } = SETTINGS_SUGGESTION;
    void _removed;
    assert.deepEqual(parseSettings(without), { ok: false, error: "invalid_account" });
    for (const bad of ["", "  ", "40 11", "4011;", "x".repeat(21), 4011]) assert.equal(parseSettings({ ...SETTINGS_SUGGESTION, bankAccount: bad }).ok, false, String(bad));
    assert.deepEqual(parseSettings({ ...SETTINGS_SUGGESTION, cashJournal: "TOOLONGJOURNAL" }), { ok: false, error: "invalid_journal" });
  });

  it("refuses unknown file conventions and a comma that is both separator and decimal mark", () => {
    assert.deepEqual(parseSettings({ ...SETTINGS_SUGGESTION, csvSeparator: "pipe" }), { ok: false, error: "invalid_csv_option" });
    assert.deepEqual(parseSettings({ ...SETTINGS_SUGGESTION, csvSeparator: "comma", csvDecimal: "comma" }), { ok: false, error: "invalid_csv_option" });
    assert.ok(parseSettings({ ...SETTINGS_SUGGESTION, csvSeparator: "comma", csvDecimal: "point" }).ok);
  });
});

describe("parseExportRequest", () => {
  it("accepts the three formats only", () => {
    for (const format of ["generic", "sage100", "odoo"]) assert.deepEqual(parseExportRequest({ format }), { ok: true, value: format });
    for (const format of ["csv", "", undefined, 3]) assert.deepEqual(parseExportRequest({ format }), { ok: false, error: "invalid_format" });
  });
});
