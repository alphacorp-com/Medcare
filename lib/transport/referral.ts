// Referral of a patient to or from another facility (docs/adr/0013). Pure, unit-tested in
// referral.test.ts.

export type TransportResult<T> = { ok: true; value: T } | { ok: false; error: string };
export const ok = <T>(value: T): TransportResult<T> => ({ ok: true, value });
export const fail = <T>(error: string): TransportResult<T> => ({ ok: false, error });

export const REFERRAL_DIRECTIONS = ["incoming", "outgoing"] as const;
export type ReferralDirection = (typeof REFERRAL_DIRECTIONS)[number];
export const TRANSPORT_MODES = ["facility_ambulance", "other_ambulance", "own_means"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export const CLOCK_SKEW_MS = 5 * 60_000;
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

// Trimmed text within `max`; null when absent; "invalid" when not a string or too long.
export function optionalText(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return "invalid";
  return value.trim() || null;
}

// An ISO date-time, never in the future (5 minutes of clock skew tolerated); absent → `now`.
export function pastDateTime(value: unknown, now: Date): Date | "invalid" | "future" {
  if (value === undefined || value === null || value === "") return now;
  if (typeof value !== "string") return "invalid";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "invalid";
  return at.getTime() > now.getTime() + CLOCK_SKEW_MS ? "future" : at;
}

export interface ReferralInput {
  facilityName: string;
  reason: string;
  transportMode: TransportMode | null;
  // State of the patient when leaving (outgoing only).
  patientCondition: string | null;
}

// `outgoing`: the patient leaves for another facility — destination, reason and means of
// transport are required. `incoming`: the patient arrives referred — only the facility is.
export function parseReferral(body: unknown, direction: ReferralDirection): TransportResult<ReferralInput> {
  if (!isRecord(body)) return fail(direction === "outgoing" ? "referral_required" : "invalid_referral");
  const facilityName = optionalText(body.facilityName, 150);
  if (facilityName === "invalid" || facilityName === null || facilityName.length < 2) return fail("referral_facility_required");
  const reason = optionalText(body.reason, 500);
  if (reason === "invalid") return fail("invalid_referral_reason");
  if (direction === "outgoing" && (reason === null || reason.length < 3)) return fail("referral_reason_required");
  const mode = body.transportMode === undefined || body.transportMode === null || body.transportMode === "" ? null : body.transportMode;
  if (mode !== null && !(TRANSPORT_MODES as readonly unknown[]).includes(mode)) return fail("invalid_transport_mode");
  if (direction === "outgoing" && mode === null) return fail("transport_mode_required");
  const patientCondition = optionalText(body.patientCondition, 500);
  if (patientCondition === "invalid") return fail("invalid_patient_condition");
  return ok({ facilityName, reason: reason ?? "", transportMode: mode as TransportMode | null, patientCondition: direction === "outgoing" ? patientCondition : null });
}

// Feedback received from the facility the patient was referred to (counter-referral).
export function parseFeedback(body: unknown, referredAt: Date, now = new Date()): TransportResult<{ feedbackAt: Date; feedbackSummary: string }> {
  if (!isRecord(body)) return fail("invalid_body");
  const summary = optionalText(body.feedbackSummary, 2000);
  if (summary === "invalid" || summary === null || summary.length < 3) return fail("feedback_required");
  const at = pastDateTime(body.feedbackAt, now);
  if (at === "invalid") return fail("invalid_date");
  if (at === "future") return fail("future_date");
  if (at.getTime() < referredAt.getTime()) return fail("before_referral");
  return ok({ feedbackAt: at, feedbackSummary: summary });
}
