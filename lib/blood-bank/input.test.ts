import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBagUpdate, parseDonation, type BagState } from "./input";

const id = "11111111-1111-4111-8111-111111111111";
const now = new Date("2026-11-10T15:00:00.000Z");
const bag = (over: Partial<BagState> = {}): BagState => ({
  status: "quarantine", collectedAt: new Date("2026-11-01T08:00:00.000Z"), product: "red_cells", bloodGroup: "A+", expiresAt: new Date("2026-12-13T00:00:00.000Z"),
  hivResult: "negative", hbvResult: "negative", hcvResult: "negative", syphilisResult: "negative", ...over,
});
const donation = (over: Record<string, unknown> = {}) => parseDonation({ donorId: id, bagNumber: "P-1", collectedAt: "2026-11-01", expiresAt: "2026-12-06", ...over }, now);

test("a new bag needs an expiry date on or after the collection day", () => {
  assert.equal(donation().ok, true);
  for (const expiresAt of [undefined, "", "2026-10-31", "2026-13-01", "2026-02-30", "06/12/2026", "2031-01-01"]) {
    assert.deepEqual(donation({ expiresAt }), { ok: false, error: "invalid_expiry" }, String(expiresAt));
  }
  assert.equal(donation({ expiresAt: "2026-11-01" }).ok, true);
});

test("a new bag is whole blood unless told otherwise, and its group is checked", () => {
  const parsed = donation({ bloodGroup: "O-" });
  assert.ok(parsed.ok);
  assert.deepEqual([parsed.value.product, parsed.value.bloodGroup], ["whole_blood", "O-"]);
  assert.deepEqual(donation({ product: "serum" }), { ok: false, error: "invalid_product" });
  assert.deepEqual(donation({ bloodGroup: "C+" }), { ok: false, error: "invalid_blood_group" });
});

test("release needs the group and a valid expiry date", () => {
  assert.equal(parseBagUpdate({ action: "release" }, bag(), now).ok, true);
  assert.deepEqual(parseBagUpdate({ action: "release" }, bag({ bloodGroup: null }), now), { ok: false, error: "bag_group_missing" });
  assert.deepEqual(parseBagUpdate({ action: "release" }, bag({ expiresAt: null }), now), { ok: false, error: "bag_expiry_missing" });
  assert.deepEqual(parseBagUpdate({ action: "release" }, bag({ expiresAt: new Date("2026-11-09T00:00:00.000Z") }), now), { ok: false, error: "bag_expired" });
});

test("an expired bag is neither served, crossmatched nor transfused, only destroyed", () => {
  const expired = bag({ status: "available", expiresAt: new Date("2026-11-05T00:00:00.000Z") });
  assert.deepEqual(parseBagUpdate({ action: "serve", at: "2026-11-10" }, expired, now), { ok: false, error: "bag_expired" });
  assert.deepEqual(parseBagUpdate({ action: "crossmatch", recipientPatientId: id, result: "compatible" }, expired, now), { ok: false, error: "bag_expired" });
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: id }, expired, now), { ok: false, error: "bag_expired" });
  assert.equal(parseBagUpdate({ action: "destroy", at: "2026-11-10", reason: "Périmée" }, expired, now).ok, true);
  // Used on its last day: accepted.
  assert.equal(parseBagUpdate({ action: "serve", at: "2026-11-05" }, expired, now).ok, true);
});

test("a transfusion needs a recipient, and a reason with any derogation", () => {
  const available = bag({ status: "available" });
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10" }, available, now), { ok: false, error: "recipient_required" });
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: "x" }, available, now), { ok: false, error: "invalid_patient" });
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: id, derogation: "because" }, available, now), { ok: false, error: "invalid_derogation" });
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: id, derogation: "rh_mismatch", derogationReason: " " }, available, now), { ok: false, error: "derogation_reason_required" });
  const parsed = parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: id, derogation: "rh_mismatch", derogationReason: "Pénurie de O-" }, available, now);
  assert.ok(parsed.ok && parsed.value.action === "transfuse");
  assert.deepEqual([parsed.value.derogation, parsed.value.derogationReason], ["rh_mismatch", "Pénurie de O-"]);
  assert.deepEqual(parseBagUpdate({ action: "transfuse", at: "2026-11-10", recipientPatientId: id }, bag({ status: "available", expiresAt: null }), now), { ok: false, error: "bag_expiry_missing" });
});

test("the crossmatch is for available red cells or whole blood", () => {
  const body = { action: "crossmatch", recipientPatientId: id, result: "compatible" };
  assert.equal(parseBagUpdate(body, bag({ status: "available" }), now).ok, true);
  assert.deepEqual(parseBagUpdate(body, bag(), now), { ok: false, error: "bag_not_available" });
  assert.deepEqual(parseBagUpdate(body, bag({ status: "available", product: "plasma" }), now), { ok: false, error: "crossmatch_not_applicable" });
  assert.deepEqual(parseBagUpdate({ ...body, result: "maybe" }, bag({ status: "available" }), now), { ok: false, error: "invalid_crossmatch_result" });
  assert.deepEqual(parseBagUpdate({ ...body, recipientPatientId: "" }, bag({ status: "available" }), now), { ok: false, error: "recipient_required" });
});

test("the label is free in quarantine, then only completed", () => {
  const change = { action: "label", product: "plasma", bloodGroup: "B-", expiresAt: "2027-10-01" };
  const inQuarantine = parseBagUpdate(change, bag(), now);
  assert.ok(inQuarantine.ok && inQuarantine.value.action === "label");
  assert.deepEqual(Object.keys(inQuarantine.value.label).sort(), ["bloodGroup", "expiresAt", "product"]);
  for (const body of [{ action: "label", bloodGroup: "B-" }, { action: "label", expiresAt: "2026-12-20" }, { action: "label", product: "plasma" }]) {
    assert.deepEqual(parseBagUpdate(body, bag({ status: "available" }), now), { ok: false, error: "bag_label_locked" });
  }
  const completed = parseBagUpdate({ action: "label", bloodGroup: "B-", expiresAt: "2026-12-20" }, bag({ status: "available", bloodGroup: null, expiresAt: null }), now);
  assert.ok(completed.ok && completed.value.action === "label");
  assert.deepEqual(parseBagUpdate({ action: "label", bloodGroup: "A+" }, bag(), now), { ok: false, error: "nothing_to_change" });
  assert.deepEqual(parseBagUpdate({ action: "label", bloodGroup: "B-" }, bag({ status: "transfused" }), now), { ok: false, error: "bag_already_used" });
});
