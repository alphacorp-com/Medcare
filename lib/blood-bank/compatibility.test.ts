import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOOD_GROUPS } from "./input";
import { aboCompatible, checkTransfusion, isBagExpired, parseGroup, type TransfusionCheck } from "./compatibility";

const P = "11111111-1111-4111-8111-111111111111";
const base = (over: Partial<TransfusionCheck> = {}): TransfusionCheck => ({
  product: "red_cells", bagGroup: "O-", recipientId: P, recipientGroup: "A+", derogation: null, crossmatch: { patientId: P, result: "compatible" }, ...over,
});

test("every group of the forms is understood, anything else is not", () => {
  for (const group of BLOOD_GROUPS) assert.ok(parseGroup(group), group);
  for (const bad of [null, undefined, "", "N/A", "A", "0+", "AB"]) assert.equal(parseGroup(bad), null);
});

test("red cells: the classic ABO table", () => {
  const can = (bag: string, recipient: string) => aboCompatible("red_cells", bag as "A", recipient as "A");
  assert.deepEqual(["O", "A", "B", "AB"].map((r) => can("O", r)), [true, true, true, true]);
  assert.deepEqual(["O", "A", "B", "AB"].map((r) => can("A", r)), [false, true, false, true]);
  assert.deepEqual(["O", "A", "B", "AB"].map((r) => can("B", r)), [false, false, true, true]);
  assert.deepEqual(["O", "A", "B", "AB"].map((r) => can("AB", r)), [false, false, false, true]);
});

test("plasma follows the reverse table, whole blood the same group only", () => {
  assert.equal(aboCompatible("plasma", "AB", "O"), true);
  assert.equal(aboCompatible("plasma", "O", "A"), false);
  assert.equal(aboCompatible("plasma", "A", "O"), true);
  assert.equal(aboCompatible("whole_blood", "O", "A"), false);
  assert.equal(aboCompatible("whole_blood", "A", "A"), true);
});

test("an ABO-incompatible transfusion is refused, whatever derogation is asked", () => {
  for (const derogation of [null, "rh_mismatch", "emergency_unknown_group"] as const) {
    assert.deepEqual(checkTransfusion(base({ bagGroup: "A+", recipientGroup: "B+", derogation })), { ok: false, error: "abo_incompatible" });
  }
});

test("Rh positive to an Rh negative recipient needs the derogation; plasma is not concerned", () => {
  assert.deepEqual(checkTransfusion(base({ bagGroup: "O+", recipientGroup: "O-" })), { ok: false, error: "rh_incompatible" });
  assert.deepEqual(checkTransfusion(base({ bagGroup: "O+", recipientGroup: "O-", derogation: "rh_mismatch" })), { ok: true, derogation: "rh_mismatch" });
  assert.deepEqual(checkTransfusion(base({ product: "plasma", bagGroup: "AB+", recipientGroup: "O-" })), { ok: true, derogation: null });
});

test("a derogation asked without need is not recorded", () => {
  assert.deepEqual(checkTransfusion(base({ derogation: "rh_mismatch" })), { ok: true, derogation: null });
});

test("red cells and whole blood need a compatible crossmatch for this very recipient", () => {
  assert.deepEqual(checkTransfusion(base({ crossmatch: { patientId: null, result: null } })), { ok: false, error: "crossmatch_required" });
  assert.deepEqual(checkTransfusion(base({ crossmatch: { patientId: "someone-else", result: "compatible" } })), { ok: false, error: "crossmatch_required" });
  assert.deepEqual(checkTransfusion(base({ crossmatch: { patientId: P, result: "incompatible" } })), { ok: false, error: "crossmatch_incompatible" });
  assert.deepEqual(checkTransfusion(base({ product: "platelets", crossmatch: { patientId: null, result: null } })), { ok: true, derogation: null });
});

test("unknown recipient group: refused, except O negative red cells in a declared emergency", () => {
  const unknown = { recipientGroup: null, crossmatch: { patientId: null, result: null } };
  assert.deepEqual(checkTransfusion(base(unknown)), { ok: false, error: "recipient_group_unknown" });
  assert.deepEqual(checkTransfusion(base({ ...unknown, derogation: "emergency_unknown_group" })), { ok: true, derogation: "emergency_unknown_group" });
  for (const over of [{ bagGroup: "O+" }, { bagGroup: "A-" }, { product: "whole_blood" as const }]) {
    assert.deepEqual(checkTransfusion(base({ ...unknown, ...over, derogation: "emergency_unknown_group" })), { ok: false, error: "emergency_requires_o_negative_red_cells" });
  }
});

test("a bag without group is never transfused", () => {
  assert.deepEqual(checkTransfusion(base({ bagGroup: null })), { ok: false, error: "bag_group_missing" });
});

test("a bag is usable until the end of its expiry day", () => {
  const expiry = new Date("2026-12-31T00:00:00.000Z");
  assert.equal(isBagExpired(expiry, new Date("2026-12-31T23:59:00.000Z")), false);
  assert.equal(isBagExpired(expiry, new Date("2027-01-01T00:00:00.000Z")), true);
  assert.equal(isBagExpired(null, new Date("2027-01-01T00:00:00.000Z")), false);
});
