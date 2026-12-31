// Suggested triage level from the vital signs taken at the desk (docs/adr/0019).
//
// The points are the NEWS2 bands of the Royal College of Physicians (2017, chart 1) for the
// four parameters MedCare records. NEWS2 has seven: respiration rate, consciousness and
// supplemental oxygen are not recorded, so the score here can only be LOWER than the real one.
// That is why the result is a floor ("at least this level"), is never applied by itself, and
// says nothing when the vital signs are reassuring: normal values do not rule out an emergency.
//
// The mapping from the NEWS2 triggers (chart 2) to MedCare's triage levels is MedCare's own
// and must be validated by the facility's clinicians.

import type { TriageAcuity } from "@prisma/client";

export type TriageVitals = {
  systolic: number | null;
  pulse: number | null;
  temperature: number | null;
  spo2: number | null;
};

export type TriageParameter = keyof TriageVitals;

export type TriageSuggestion = {
  acuity: Extract<TriageAcuity, "resuscitation" | "emergent" | "urgent">;
  score: number;
  // Parameters that scored, worst first: what the nurse is shown as the reason.
  reasons: { parameter: TriageParameter; value: number; points: number }[];
};

// NEWS2 is an adult score: not for children under 16.
export const NEWS_MINIMUM_AGE = 16;

// [upper bound inclusive, points], ascending; the last band is open-ended.
type Bands = readonly (readonly [number, number])[];
const BANDS: Record<TriageParameter, Bands> = {
  spo2: [[91, 3], [93, 2], [95, 1], [Infinity, 0]],
  systolic: [[90, 3], [100, 2], [110, 1], [219, 0], [Infinity, 3]],
  pulse: [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [Infinity, 3]],
  temperature: [[35.0, 3], [36.0, 1], [38.0, 0], [39.0, 1], [Infinity, 2]],
};
const PARAMETERS = Object.keys(BANDS) as TriageParameter[];

export function newsPoints(parameter: TriageParameter, value: number): number {
  for (const [upper, points] of BANDS[parameter]) if (value <= upper) return points;
  return 0;
}

export function ageInYears(birthDate: Date, now: Date): number {
  const years = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < birthDate.getUTCMonth() ||
    (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate());
  return beforeBirthday ? years - 1 : years;
}

// Null: nothing to suggest (child, unknown age, no vital sign, or no trigger reached).
export function suggestTriage(vitals: TriageVitals, ageYears: number | null): TriageSuggestion | null {
  if (ageYears === null || ageYears < NEWS_MINIMUM_AGE) return null;

  const reasons: TriageSuggestion["reasons"] = [];
  for (const parameter of PARAMETERS) {
    const value = vitals[parameter];
    if (value === null || !Number.isFinite(value) || value <= 0) continue;
    const points = newsPoints(parameter, value);
    if (points > 0) reasons.push({ parameter, value, points });
  }
  const score = reasons.reduce((sum, reason) => sum + reason.points, 0);
  const hasRedScore = reasons.some((reason) => reason.points === 3);

  // NEWS2 chart 2: 7 or more = high risk; 5-6 = medium; a 3 in one parameter = low-medium.
  const acuity = score >= 7 ? "resuscitation" : score >= 5 ? "emergent" : hasRedScore ? "urgent" : null;
  if (!acuity) return null;
  reasons.sort((a, b) => b.points - a.points);
  return { acuity, score, reasons };
}

const SEVERITY: TriageAcuity[] = ["non_urgent", "less_urgent", "urgent", "emergent", "resuscitation"];

// The suggestion is a floor: it is worth showing only above the level already chosen.
export function isMoreSevere(suggested: TriageAcuity, chosen: TriageAcuity | null): boolean {
  return chosen === null || SEVERITY.indexOf(suggested) > SEVERITY.indexOf(chosen);
}
