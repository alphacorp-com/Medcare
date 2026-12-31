import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeedback, parseReferral } from "./referral";
import { ambulanceDownDays, parseAmbulance, parseStatusChange, parseTripCancel, parseTripDeparture, parseTripReturn, type StatusChange } from "./ambulance";

const now = new Date("2027-01-15T10:00:00.000Z");
const AMB = "11111111-1111-4111-8111-111111111111";
const REF = "22222222-2222-4222-8222-222222222222";

test("an outgoing referral needs a destination, a reason and a means of transport", () => {
  assert.deepEqual(parseReferral(undefined, "outgoing"), { ok: false, error: "referral_required" });
  assert.deepEqual(parseReferral({ reason: "Scanner indisponible", transportMode: "own_means" }, "outgoing"), { ok: false, error: "referral_facility_required" });
  assert.deepEqual(parseReferral({ facilityName: "Hôpital Central", transportMode: "own_means" }, "outgoing"), { ok: false, error: "referral_reason_required" });
  assert.deepEqual(parseReferral({ facilityName: "Hôpital Central", reason: "Scanner indisponible" }, "outgoing"), { ok: false, error: "transport_mode_required" });
  assert.deepEqual(parseReferral({ facilityName: "Hôpital Central", reason: "Scanner", transportMode: "taxi" }, "outgoing"), { ok: false, error: "invalid_transport_mode" });
  assert.deepEqual(parseReferral({ facilityName: " Hôpital Central ", reason: " Scanner indisponible ", transportMode: "facility_ambulance", patientCondition: " Stable " }, "outgoing"), {
    ok: true, value: { facilityName: "Hôpital Central", reason: "Scanner indisponible", transportMode: "facility_ambulance", patientCondition: "Stable" },
  });
});

test("an incoming referral only needs the facility the patient comes from", () => {
  assert.deepEqual(parseReferral({ facilityName: "CSI de Nkolbisson" }, "incoming"), { ok: true, value: { facilityName: "CSI de Nkolbisson", reason: "", transportMode: null, patientCondition: null } });
  assert.deepEqual(parseReferral({ facilityName: "x" }, "incoming"), { ok: false, error: "referral_facility_required" });
  assert.deepEqual(parseReferral({ facilityName: "CSI", reason: "x".repeat(501) }, "incoming"), { ok: false, error: "invalid_referral_reason" });
  // The patient's state at departure is ours to write only when we send the patient.
  const parsed = parseReferral({ facilityName: "CSI", patientCondition: "Grave" }, "incoming");
  assert.ok(parsed.ok);
  assert.equal(parsed.value.patientCondition, null);
});

test("feedback is dated after the referral and never in the future", () => {
  const referredAt = new Date("2027-01-10T08:00:00.000Z");
  assert.deepEqual(parseFeedback({ feedbackSummary: "ab" }, referredAt, now), { ok: false, error: "feedback_required" });
  assert.deepEqual(parseFeedback({ feedbackSummary: "Opéré", feedbackAt: "2027-01-09T08:00:00.000Z" }, referredAt, now), { ok: false, error: "before_referral" });
  assert.deepEqual(parseFeedback({ feedbackSummary: "Opéré", feedbackAt: "2027-01-16T08:00:00.000Z" }, referredAt, now), { ok: false, error: "future_date" });
  assert.deepEqual(parseFeedback({ feedbackSummary: " Opéré, sortie J5 " }, referredAt, now), { ok: true, value: { feedbackAt: now, feedbackSummary: "Opéré, sortie J5" } });
});

test("an ambulance has one spelling of its plate; going out of service needs a note", () => {
  assert.deepEqual(parseAmbulance({ plate: " ce  123 ab ", label: "Ambulance 1" }), { ok: true, value: { plate: "CE 123 AB", label: "Ambulance 1" } });
  assert.deepEqual(parseAmbulance({ plate: "x", label: "Ambulance 1" }), { ok: false, error: "invalid_plate" });
  assert.deepEqual(parseAmbulance({ plate: "CE 123 AB" }), { ok: false, error: "invalid_label" });
  assert.deepEqual(parseStatusChange({ status: "broken" }, "in_service"), { ok: false, error: "note_required" });
  assert.deepEqual(parseStatusChange({ status: "broken", note: "Boîte de vitesses" }, "in_service"), { ok: true, value: { status: "broken", note: "Boîte de vitesses" } });
  assert.deepEqual(parseStatusChange({ status: "in_service" }, "broken"), { ok: true, value: { status: "in_service", note: null } });
  assert.deepEqual(parseStatusChange({ status: "broken", note: "encore" }, "broken"), { ok: false, error: "same_status" });
  assert.deepEqual(parseStatusChange({ status: "flying" }, "broken"), { ok: false, error: "invalid_status" });
});

const departure = (over: Record<string, unknown> = {}) => ({ ambulanceId: AMB, purpose: "patient_referral", origin: "Urgences", destination: "Hôpital Central", driverName: "M. Fictif", odometerStart: 45210, ...over });

test("a departure is checked", () => {
  const parsed = parseTripDeparture(departure({ referralId: REF, odometerStart: "45210" }), now);
  assert.ok(parsed.ok);
  assert.deepEqual([parsed.value.departedAt, parsed.value.odometerStart, parsed.value.referralId], [now, 45210, REF]);
  const cases: [Record<string, unknown>, string][] = [
    [{ ambulanceId: "x" }, "invalid_ambulance"], [{ purpose: "picnic" }, "invalid_purpose"], [{ referralId: "x" }, "invalid_referral"],
    [{ purpose: "other", referralId: REF }, "invalid_referral"], [{ origin: " " }, "invalid_origin"], [{ destination: "" }, "invalid_destination"],
    [{ driverName: undefined }, "driver_required"], [{ odometerStart: -1 }, "invalid_odometer"], [{ odometerStart: 1.5 }, "invalid_odometer"],
    [{ odometerStart: undefined }, "invalid_odometer"], [{ departedAt: "2027-01-15T10:10:00.000Z" }, "future_date"], [{ departedAt: "hier" }, "invalid_date"],
  ];
  for (const [over, error] of cases) assert.deepEqual(parseTripDeparture(departure(over), now), { ok: false, error }, JSON.stringify(over));
});

test("a return follows the departure and the odometer never goes back", () => {
  const trip = { departedAt: new Date("2027-01-15T08:00:00.000Z"), odometerStart: 45210 };
  assert.deepEqual(parseTripReturn({ odometerEnd: 45260, returnedAt: "2027-01-15T09:30:00.000Z" }, trip, now), { ok: true, value: { returnedAt: new Date("2027-01-15T09:30:00.000Z"), odometerEnd: 45260 } });
  assert.equal(parseTripReturn({ odometerEnd: 45210 }, trip, now).ok, true);
  assert.deepEqual(parseTripReturn({ odometerEnd: 45209 }, trip, now), { ok: false, error: "odometer_decreased" });
  assert.deepEqual(parseTripReturn({ odometerEnd: 45260, returnedAt: "2027-01-15T07:59:00.000Z" }, trip, now), { ok: false, error: "return_before_departure" });
  assert.deepEqual(parseTripReturn({ odometerEnd: 45260, returnedAt: "2027-01-15T11:00:00.000Z" }, trip, now), { ok: false, error: "future_date" });
  assert.deepEqual(parseTripReturn({}, trip, now), { ok: false, error: "invalid_odometer" });
  assert.deepEqual(parseTripCancel({ reason: "ab" }), { ok: false, error: "reason_required" });
});

test("down days: days with ambulances but none in service, judged at the end of each day", () => {
  const tz = "Africa/Douala";
  const end = new Date("2027-02-10T10:00:00.000Z");
  const at = (iso: string, status: StatusChange["status"], ambulanceId = "a"): StatusChange => ({ ambulanceId, status, changedAt: new Date(iso) });
  assert.equal(ambulanceDownDays([], "202701", end, tz), null);
  // Registered on the 5th, broken from the 10th to the 13th (back in service on the 14th).
  const one = [at("2027-01-05T08:00:00Z", "in_service"), at("2027-01-10T09:00:00Z", "broken"), at("2027-01-14T09:00:00Z", "in_service")];
  assert.equal(ambulanceDownDays(one, "202701", end, tz), 4);
  // A second vehicle in service the whole time: the facility was never without an ambulance.
  assert.equal(ambulanceDownDays([...one, at("2027-01-01T08:00:00Z", "in_service", "b")], "202701", end, tz), 0);
  // Broken and repaired the same day: in service at the end of the day.
  assert.equal(ambulanceDownDays([at("2027-01-05T08:00:00Z", "in_service"), at("2027-01-10T09:00:00Z", "broken"), at("2027-01-10T17:00:00Z", "in_service")], "202701", end, tz), 0);
  // A retired vehicle is no longer part of the fleet: no ambulance at all is not "down".
  assert.equal(ambulanceDownDays([at("2027-01-05T08:00:00Z", "in_service"), at("2027-01-10T09:00:00Z", "retired")], "202701", end, tz), 0);
  // Still broken at the end of December: every day of January counts; a state carries over months.
  assert.equal(ambulanceDownDays([at("2026-12-20T08:00:00Z", "maintenance")], "202701", end, tz), 31);
  // The current month stops at today (the 15th): days to come are not counted.
  assert.equal(ambulanceDownDays([at("2026-12-20T08:00:00Z", "broken")], "202701", now, tz), 15);
  // 23:30 UTC on the 9th is already the 10th in Douala.
  assert.equal(ambulanceDownDays([at("2027-01-05T08:00:00Z", "in_service"), at("2027-01-09T23:30:00Z", "broken"), at("2027-01-11T08:00:00Z", "in_service")], "202701", end, tz), 1);
});
