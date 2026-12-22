import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEquipment } from "./equipment-input";

const U = "11111111-1111-4111-8111-111111111111";

describe("parseEquipment", () => {
  it("creates with a code and a label, type defaulting to other, code upper-cased", () => {
    const r = parseEquipment({ code: " lit-01 ", label: "Lit médicalisé" }, { partial: false });
    assert.deepEqual(r, { ok: true, value: { code: "LIT-01", label: "Lit médicalisé", type: "other" } });
  });

  it("requires a valid code and label on creation, not on update", () => {
    assert.deepEqual(parseEquipment({ label: "x" }, { partial: false }), { ok: false, error: "invalid_code" });
    assert.deepEqual(parseEquipment({ code: "a b", label: "x" }, { partial: false }), { ok: false, error: "invalid_code" });
    assert.deepEqual(parseEquipment({ code: "A1" }, { partial: false }), { ok: false, error: "invalid_label" });
    assert.deepEqual(parseEquipment({ status: "broken" }, { partial: true }), { ok: true, value: { status: "broken" } });
  });

  it("reads optional fields, null clearing them", () => {
    const r = parseEquipment({ brand: "Philips", model: "", acquiredAt: "2026-03-05", acquisitionCost: "1500000.456", supplierId: U, storageLocationId: null, warrantyUntil: null }, { partial: true });
    assert.deepEqual(r, { ok: true, value: { brand: "Philips", model: null, acquiredAt: new Date("2026-03-05"), acquisitionCost: 1_500_000.46, supplierId: U, storageLocationId: null, warrantyUntil: null } });
  });

  it("refuses unknown types and statuses, bad dates, costs, ids and over-long texts", () => {
    const base = { code: "A1", label: "x" };
    assert.deepEqual(parseEquipment({ ...base, type: "laptop" }, { partial: false }), { ok: false, error: "invalid_type" });
    assert.deepEqual(parseEquipment({ ...base, status: "lost" }, { partial: false }), { ok: false, error: "invalid_status" });
    assert.deepEqual(parseEquipment({ ...base, acquiredAt: "2026-02-31" }, { partial: false }), { ok: false, error: "invalid_date" });
    for (const cost of [-1, "abc", 1e12, true]) assert.deepEqual(parseEquipment({ ...base, acquisitionCost: cost }, { partial: false }), { ok: false, error: "invalid_cost" }, String(cost));
    assert.deepEqual(parseEquipment({ ...base, supplierId: "nope" }, { partial: false }), { ok: false, error: "invalid_supplier" });
    assert.deepEqual(parseEquipment({ ...base, storageLocationId: "nope" }, { partial: false }), { ok: false, error: "invalid_location" });
    assert.deepEqual(parseEquipment({ ...base, brand: "x".repeat(81) }, { partial: false }), { ok: false, error: "invalid_text" });
  });
});
