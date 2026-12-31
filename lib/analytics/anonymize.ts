// De-identification rules of the data exports (docs/adr/0014). Pure, unit-tested in
// anonymize.test.ts. Nothing here reads the database.
//
// What these rules do and do not guarantee:
//  - an AGGREGATED export holds counts only, and hides every cell under SMALL_CELL_THRESHOLD;
//  - a DETAILED export holds one line per event with a pseudonym instead of the patient. It
//    is pseudonymised, NOT anonymous: a rare diagnosis in a small town can still point at
//    someone. It is meant for a partner bound by a contract, never for publication.

import { createHmac } from "node:crypto";
import { ageBand, type AgeBandScheme } from "@/lib/reports/age-bands";

// ── Pseudonyms ──────────────────────────────────────────────────────────────

export type PseudonymKind = "patient" | "stay";

const PSEUDONYM_PREFIX: Record<PseudonymKind, string> = { patient: "P", stay: "S" };
// 64 bits of the HMAC: no realistic collision within one facility, and short enough to read.
const PSEUDONYM_HEX_LENGTH = 16;

// A stable stand-in for a patient or a stay. The same id always gives the same pseudonym for
// a given key, so the lines of one patient can be followed across datasets and exports; the
// kind is part of the message, so a patient and a stay never share one. Without the key the
// id cannot be recovered or even confirmed.
export function pseudonym(key: Buffer, kind: PseudonymKind, id: string): string {
  const digest = createHmac("sha256", key).update(`${kind}:${id}`).digest("hex");
  return `${PSEUDONYM_PREFIX[kind]}-${digest.slice(0, PSEUDONYM_HEX_LENGTH)}`;
}

// ── Age bands ───────────────────────────────────────────────────────────────

// A birth date never leaves the facility: only the band the patient was in at the event.
// Deliberately coarser than the RMA3 schemes at the top end (one band from 65 years).
export const EXPORT_AGE_BANDS: AgeBandScheme = [
  { key: "0-11m", label: "0-11 mois", fromMonths: 0, toMonths: 12 },
  { key: "1-4y", label: "1-4 ans", fromMonths: 12, toMonths: 60 },
  { key: "5-14y", label: "5-14 ans", fromMonths: 60, toMonths: 180 },
  { key: "15-24y", label: "15-24 ans", fromMonths: 180, toMonths: 300 },
  { key: "25-49y", label: "25-49 ans", fromMonths: 300, toMonths: 600 },
  { key: "50-64y", label: "50-64 ans", fromMonths: 600, toMonths: 780 },
  { key: "65y+", label: "65 ans et +", fromMonths: 780, toMonths: null },
];

export function exportAgeBand(birthDate: Date, at: Date): string {
  // The scheme is open-ended from birth, so every age has a band.
  return ageBand(EXPORT_AGE_BANDS, birthDate, at)!;
}

// ── Sensitive diagnoses ─────────────────────────────────────────────────────

// ICD-10 codes that reveal an HIV, viral hepatitis or sexually transmitted infection status,
// the same scope as MODULE_HIV. Never in a detailed export; in an aggregated one only for a
// holder of MODULE_HIV.
// TO BE VALIDATED by a clinician: the list is the author's reading of ICD-10, not an
// official one. Adding a code here is safe (it hides more); removing one is not.
const SENSITIVE_CATEGORY_RANGES: readonly (readonly [string, string])[] = [
  ["B15", "B19"], // viral hepatitis
  ["B20", "B24"], // HIV disease
  ["A50", "A64"], // infections with a predominantly sexual mode of transmission
];
const SENSITIVE_CODE_PREFIXES: readonly string[] = [
  "Z21", // asymptomatic HIV infection
  "R75", // laboratory evidence of HIV
  "O987", // HIV complicating pregnancy
  "Z206", // contact with HIV
  "Z717", // HIV counselling
  "Z114", // screening for HIV
  "Z113", // screening for STI
  "Z202", // contact with STI
  "Z224", // carrier of STI
  "Z225", // carrier of viral hepatitis
  "O984", // viral hepatitis complicating pregnancy
  "O981", // syphilis complicating pregnancy
  "O982", // gonorrhoea complicating pregnancy
  "O983", // other STI complicating pregnancy
];

// "b20.1 " → "B201"
function normalizeIcd10(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isSensitiveIcd10(code: string): boolean {
  const normalized = normalizeIcd10(code);
  const category = normalized.slice(0, 3);
  if (SENSITIVE_CATEGORY_RANGES.some(([from, to]) => category >= from && category <= to)) return true;
  return SENSITIVE_CODE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

// ── Small cells ─────────────────────────────────────────────────────────────

// A count from 1 to 4 is hidden: with so few people, the cell describes them.
export const SMALL_CELL_THRESHOLD = 5;
export const SMALL_CELL_MARK = `<${SMALL_CELL_THRESHOLD}`;

export function isSmallCell(count: number): boolean {
  return count > 0 && count < SMALL_CELL_THRESHOLD;
}
