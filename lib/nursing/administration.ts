// Medication administration record (docs/adr/0010): server-side validation of a dose given,
// refused or not given. Pure, unit-tested in administration.test.ts.

export type AdministrationResult<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): AdministrationResult<T> => ({ ok: true, value });
const fail = <T>(error: string): AdministrationResult<T> => ({ ok: false, error });

export const ADMINISTRATION_STATUSES = ["given", "refused", "not_given"] as const;
export type AdministrationStatus = (typeof ADMINISTRATION_STATUSES)[number];

// A second dose of the same line this soon after one given needs an explicit confirmation.
export const REPEAT_WINDOW_MINUTES = 30;
const CLOCK_SKEW_MS = 5 * 60_000;
// A prescription in one of these states is no longer followed.
const INACTIVE_PRESCRIPTION = new Set(["cancelled", "expired"]);
// A stay in one of these states is over: nothing more is given on it.
const CLOSED_STAY = new Set(["discharged", "transferred", "deceased"]);

export const isStayOpen = (status: string) => !CLOSED_STAY.has(status);

export interface PrescribedLine {
  drug: string;
  dosage: string;
}

export interface AdministrationContext {
  prescriptionStatus: string;
  prescribedAt: Date;
  lines: PrescribedLine[];
}

export interface AdministrationInput {
  lineIndex: number;
  // Snapshots of the prescribed line, so the record still reads without the prescription.
  drugName: string;
  prescribedDosage: string | null;
  status: AdministrationStatus;
  dose: string | null;
  reason: string | null;
  notes: string | null;
  administeredAt: Date;
  confirmRepeat: boolean;
}

function text(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return "invalid";
  return value.trim() || null;
}

export function parseAdministration(body: unknown, context: AdministrationContext, now = new Date()): AdministrationResult<AdministrationInput> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("invalid_body");
  const b = body as Record<string, unknown>;
  if (INACTIVE_PRESCRIPTION.has(context.prescriptionStatus)) return fail("prescription_not_active");

  const line = typeof b.lineIndex === "number" && Number.isInteger(b.lineIndex) ? context.lines[b.lineIndex] : undefined;
  if (!line || !line.drug.trim()) return fail("invalid_line");
  if (!(ADMINISTRATION_STATUSES as readonly unknown[]).includes(b.status)) return fail("invalid_status");
  const status = b.status as AdministrationStatus;

  let administeredAt = now;
  if (b.administeredAt !== undefined && b.administeredAt !== null && b.administeredAt !== "") {
    if (typeof b.administeredAt !== "string") return fail("invalid_date");
    administeredAt = new Date(b.administeredAt);
    if (Number.isNaN(administeredAt.getTime())) return fail("invalid_date");
    if (administeredAt.getTime() > now.getTime() + CLOCK_SKEW_MS) return fail("future_date");
  }
  if (administeredAt.getTime() < context.prescribedAt.getTime()) return fail("before_prescription");

  const dose = text(b.dose, 255);
  const reason = text(b.reason, 255);
  const notes = text(b.notes, 500);
  if (dose === "invalid") return fail("invalid_dose");
  if (reason === "invalid") return fail("invalid_reason");
  if (notes === "invalid") return fail("invalid_notes");
  // A dose that was not given must say why.
  if (status !== "given" && (reason === null || reason.length < 3)) return fail("reason_required");

  const prescribedDosage = line.dosage.trim() || null;
  return ok({
    lineIndex: b.lineIndex as number,
    drugName: line.drug.trim().slice(0, 255),
    prescribedDosage,
    status,
    dose: status === "given" ? dose ?? prescribedDosage : null,
    reason: status === "given" ? null : reason,
    notes,
    administeredAt,
    confirmRepeat: b.confirmRepeat === true,
  });
}

// The dose given closest to `at` within the repeat window, if any.
export function recentDose(givenAt: readonly Date[], at: Date): Date | null {
  const windowMs = REPEAT_WINDOW_MINUTES * 60_000;
  const near = givenAt.filter((given) => Math.abs(given.getTime() - at.getTime()) < windowMs);
  return near.length === 0 ? null : near.reduce((a, b) => (Math.abs(a.getTime() - at.getTime()) <= Math.abs(b.getTime() - at.getTime()) ? a : b));
}

export function parseVoid(body: unknown): AdministrationResult<{ reason: string }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("invalid_body");
  const reason = text((body as Record<string, unknown>).reason, 255);
  if (reason === "invalid" || reason === null || reason.length < 3) return fail("reason_required");
  return ok({ reason });
}
