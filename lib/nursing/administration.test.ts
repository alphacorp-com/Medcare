import { test } from "node:test";
import assert from "node:assert/strict";
import { isStayOpen, parseAdministration, parseVoid, recentDose, type AdministrationContext } from "./administration";

const now = new Date("2026-12-31T10:00:00.000Z");
const context = (over: Partial<AdministrationContext> = {}): AdministrationContext => ({
  prescriptionStatus: "dispensed", prescribedAt: new Date("2026-12-30T08:00:00.000Z"),
  lines: [{ drug: "Paracétamol 500 mg", dosage: "1 g" }, { drug: "Amoxicilline 500 mg", dosage: "" }], ...over,
});
const parse = (body: Record<string, unknown>, over: Partial<AdministrationContext> = {}) => parseAdministration({ lineIndex: 0, status: "given", ...body }, context(over), now);

test("a given dose defaults to now and to the prescribed dosage", () => {
  const parsed = parse({});
  assert.ok(parsed.ok);
  assert.deepEqual(
    { drug: parsed.value.drugName, prescribed: parsed.value.prescribedDosage, dose: parsed.value.dose, reason: parsed.value.reason, at: parsed.value.administeredAt },
    { drug: "Paracétamol 500 mg", prescribed: "1 g", dose: "1 g", reason: null, at: now }
  );
  const half = parse({ dose: " 500 mg ", lineIndex: 1 });
  assert.ok(half.ok);
  assert.deepEqual([half.value.dose, half.value.prescribedDosage, half.value.drugName], ["500 mg", null, "Amoxicilline 500 mg"]);
});

test("a dose refused or not given needs a reason and records no dose", () => {
  for (const status of ["refused", "not_given"]) {
    assert.deepEqual(parse({ status }), { ok: false, error: "reason_required" });
    assert.deepEqual(parse({ status, reason: "x" }), { ok: false, error: "reason_required" });
    const parsed = parse({ status, reason: "Patient à jeun", dose: "1 g" });
    assert.ok(parsed.ok);
    assert.deepEqual([parsed.value.dose, parsed.value.reason], [null, "Patient à jeun"]);
  }
});

test("the line must exist in the prescription", () => {
  for (const lineIndex of [2, -1, 0.5, "0", null, undefined]) assert.deepEqual(parse({ lineIndex }), { ok: false, error: "invalid_line" }, String(lineIndex));
  assert.deepEqual(parse({}, { lines: [{ drug: " ", dosage: "" }] }), { ok: false, error: "invalid_line" });
});

test("nothing is recorded on a cancelled or expired prescription; an undispensed one is allowed", () => {
  assert.deepEqual(parse({}, { prescriptionStatus: "cancelled" }), { ok: false, error: "prescription_not_active" });
  assert.deepEqual(parse({}, { prescriptionStatus: "expired" }), { ok: false, error: "prescription_not_active" });
  for (const prescriptionStatus of ["pending", "validated", "dispensed"]) assert.equal(parse({}, { prescriptionStatus }).ok, true);
});

test("the time is neither in the future nor before the prescription", () => {
  assert.deepEqual(parse({ administeredAt: "2026-12-31T10:10:00.000Z" }), { ok: false, error: "future_date" });
  assert.equal(parse({ administeredAt: "2026-12-31T10:04:00.000Z" }).ok, true);
  assert.deepEqual(parse({ administeredAt: "2026-12-30T07:59:00.000Z" }), { ok: false, error: "before_prescription" });
  assert.deepEqual(parse({ administeredAt: "hier" }), { ok: false, error: "invalid_date" });
  assert.deepEqual(parse({ administeredAt: 12 }), { ok: false, error: "invalid_date" });
});

test("status, texts and body are checked", () => {
  assert.deepEqual(parse({ status: "maybe" }), { ok: false, error: "invalid_status" });
  assert.deepEqual(parse({ dose: "x".repeat(256) }), { ok: false, error: "invalid_dose" });
  assert.deepEqual(parse({ notes: "x".repeat(501) }), { ok: false, error: "invalid_notes" });
  assert.deepEqual(parse({ notes: 3 }), { ok: false, error: "invalid_notes" });
  assert.deepEqual(parseAdministration(null, context(), now), { ok: false, error: "invalid_body" });
  assert.equal(parse({ confirmRepeat: "true" }).ok && parse({ confirmRepeat: "true" }).ok, true);
  const confirmed = parse({ confirmRepeat: true });
  const loose = parse({ confirmRepeat: "true" });
  assert.ok(confirmed.ok && loose.ok);
  assert.deepEqual([confirmed.value.confirmRepeat, loose.value.confirmRepeat], [true, false]);
});

test("a dose given less than 30 minutes away is a repeat, before or after", () => {
  const at = new Date("2026-12-31T10:00:00.000Z");
  const d = (iso: string) => new Date(iso);
  assert.equal(recentDose([], at), null);
  assert.equal(recentDose([d("2026-12-31T09:30:00.000Z"), d("2026-12-31T10:30:00.000Z")], at), null);
  assert.deepEqual(recentDose([d("2026-12-31T09:31:00.000Z")], at), d("2026-12-31T09:31:00.000Z"));
  assert.deepEqual(recentDose([d("2026-12-31T09:40:00.000Z"), d("2026-12-31T10:05:00.000Z")], at), d("2026-12-31T10:05:00.000Z"));
});

test("voiding needs a reason; a stay that is over takes no more doses", () => {
  assert.deepEqual(parseVoid({ reason: " " }), { ok: false, error: "reason_required" });
  assert.deepEqual(parseVoid({ reason: "Mauvais patient" }), { ok: true, value: { reason: "Mauvais patient" } });
  assert.deepEqual(["pre_admission", "in_progress", "discharged", "transferred", "deceased"].map(isStayOpen), [true, true, false, false, false]);
});
