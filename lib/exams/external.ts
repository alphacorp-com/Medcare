// External exams (docs/adr/0016): a patient sent by a prescriber outside the facility comes
// for one exam, without admission, triage or consultation. Pure, unit-tested in
// external.test.ts.
//
// The exam is an ordinary ExamRequest without a stay, billed and held until paid like any
// other. What makes it external is the outside prescriber's name, kept on the request:
// `prescriberId` is then the staff member who recorded the request, not a prescriber.

export const EXTERNAL_LIMITS = { prescriber: 150, facility: 150 } as const;

export interface ExternalOrigin {
  externalPrescriber: string;
  externalFacility: string | null;
}

export type ExternalOriginResult =
  | { ok: true; value: ExternalOrigin | null }
  | { ok: false; error: "invalid_external" | "external_prescriber_required" | "external_too_long" | "external_with_stay" };

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

// `raw` is the request body's `external` field: absent for an internal exam, or
// { prescriber, facility? }. An external exam cannot be tied to a stay: a patient who is
// admitted here has a prescriber here.
export function parseExternalOrigin(raw: unknown, hasStay: boolean): ExternalOriginResult {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "invalid_external" };
  const { prescriber, facility } = raw as { prescriber?: unknown; facility?: unknown };
  if (typeof prescriber !== "string" || (facility !== undefined && facility !== null && typeof facility !== "string")) {
    return { ok: false, error: "invalid_external" };
  }
  const externalPrescriber = clean(prescriber);
  const externalFacility = typeof facility === "string" ? clean(facility) : "";
  if (!externalPrescriber) return { ok: false, error: "external_prescriber_required" };
  if (externalPrescriber.length > EXTERNAL_LIMITS.prescriber || externalFacility.length > EXTERNAL_LIMITS.facility) {
    return { ok: false, error: "external_too_long" };
  }
  if (hasStay) return { ok: false, error: "external_with_stay" };
  return { ok: true, value: { externalPrescriber, externalFacility: externalFacility || null } };
}

// The prescriber to show for an exam: the outside one, with the facility, when there is one.
export function externalPrescriberLabel(exam: { externalPrescriber: string | null; externalFacility: string | null }): string | null {
  if (!exam.externalPrescriber) return null;
  return exam.externalFacility ? `${exam.externalPrescriber} (${exam.externalFacility})` : exam.externalPrescriber;
}
