// The datasets a facility can export, and how each becomes a table. Pure, unit-tested in
// datasets.test.ts: the rows come from datasets-data.ts, already limited to the facility
// and to the period.
//
// A fixed catalogue rather than a free query builder: every column that can leave the
// facility is written here, so a name, an IPP, a phone number or a free-text note cannot
// leak by a forgotten filter. Adding a column is a reviewed change (docs/adr/0014).
//
// Headers and coded values are stable English identifiers (a partner's scripts depend on
// them); the screen shows a bilingual data dictionary.

import { exportAgeBand, isSensitiveIcd10, isSmallCell, pseudonym, SMALL_CELL_MARK } from "@/lib/analytics/anonymize";
import { monthKeyOf } from "@/lib/analytics/period";

import { COLUMNS, type DatasetId, type ExportLevel } from "@/lib/analytics/catalog";

export { COLUMNS, DATASET_IDS, EXPORT_LEVELS, PERSONAL_DATASETS, type DatasetId, type ExportLevel } from "@/lib/analytics/catalog";

// ── Input rows (what the loaders select, nothing more) ──────────────────────

interface PatientFacts {
  patientId: string;
  birthDate: Date;
  gender: string;
}

export interface ActivityRow extends PatientFacts {
  stayId: string;
  admissionDate: Date;
  dischargeDate: Date | null;
  type: string;
  status: string;
  // The department name comes from the facility's own list, not from free text.
  department: string | null;
}

export interface MorbidityRow extends PatientFacts {
  stayId: string | null;
  recordedAt: Date;
  icd10Code: string;
  // Label of the facility's ICD-10 catalogue, never the text kept on the diagnosis.
  icd10Label: string | null;
  context: string;
  kind: string;
  isNewCase: boolean;
  isSuspected: boolean;
}

// A direct pharmacy sale to an anonymous customer has no patient (docs/adr/0017): its age and
// sex are unknown, and `patientId` is then a key of the sale, one customer per sale.
export interface BillingRow {
  patientId: string;
  birthDate: Date | null;
  gender: string | null;
  stayId: string | null;
  createdAt: Date;
  // The kind of act only (consultation, exam…): a line's description can name an HIV test.
  sourceType: string;
  amount: number;
  payerAmount: number;
  exemptionAmount: number;
}

export interface ConsumptionRow {
  occurredAt: Date;
  article: string;
  category: string | null;
  articleType: string | null;
  unit: string | null;
  movementType: string;
  // Signed: negative when the article leaves the stock.
  quantity: number;
}

export type DatasetRows =
  | { dataset: "activity"; rows: readonly ActivityRow[] }
  | { dataset: "morbidity"; rows: readonly MorbidityRow[] }
  | { dataset: "billing"; rows: readonly BillingRow[] }
  | { dataset: "consumption"; rows: readonly ConsumptionRow[] };

// ── Output ──────────────────────────────────────────────────────────────────

export type Cell = string | number | null;

export interface ExportTable {
  header: string[];
  rows: Cell[][];
  // Aggregated cells hidden because they describe fewer than five patients.
  suppressedCells: number;
  // Lines left out because their diagnosis is sensitive (HIV, hepatitis, STI).
  excludedSensitive: number;
}

export interface ExportContext {
  // The facility's pseudonymisation key (pseudonym-key.ts).
  key: Buffer;
  // True for a holder of MODULE_HIV: sensitive diagnoses then appear in AGGREGATED exports.
  // Never read for a detailed export.
  includeSensitiveAggregates: boolean;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

const round2 = (value: number) => Math.round(value * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

const compareCells = (a: Cell[], b: Cell[]) => {
  for (let i = 0; i < a.length; i++) {
    const left = String(a[i] ?? "");
    const right = String(b[i] ?? "");
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
};

interface Group {
  dimensions: string[];
  events: number;
  patients: Set<string>;
  sums: number[];
}

// Counts events per combination of dimensions and adds up the measures. When `patientId` is
// given, a cell describing fewer than five DISTINCT patients (not events: six invoice lines
// can belong to one person) loses its count and its sums.
function aggregate<R>(
  rows: readonly R[],
  dimensionsOf: (row: R) => string[],
  measuresOf: (row: R) => number[],
  patientIdOf: ((row: R) => string) | null,
  round: (value: number) => number
): { rows: Cell[][]; suppressedCells: number } {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const dimensions = dimensionsOf(row);
    // The separator cannot appear in a dimension: unit separator control character.
    const groupKey = dimensions.join("\u001f");
    let group = groups.get(groupKey);
    if (!group) {
      group = { dimensions, events: 0, patients: new Set(), sums: [] };
      groups.set(groupKey, group);
    }
    group.events += 1;
    if (patientIdOf) group.patients.add(patientIdOf(row));
    measuresOf(row).forEach((value, i) => {
      group.sums[i] = (group.sums[i] ?? 0) + value;
    });
  }

  let suppressedCells = 0;
  const table = [...groups.values()].map((group): Cell[] => {
    if (patientIdOf && isSmallCell(group.patients.size)) {
      suppressedCells += 1;
      return [...group.dimensions, SMALL_CELL_MARK, ...group.sums.map(() => null)];
    }
    return [...group.dimensions, group.events, ...group.sums.map(round)];
  });
  return { rows: table.sort(compareCells), suppressedCells };
}

const NONE = "";
// Age band and sex of a customer who is not a registered patient.
const UNKNOWN = "unknown";
const billingAgeBand = (r: BillingRow) => (r.birthDate ? exportAgeBand(r.birthDate, r.createdAt) : UNKNOWN);

// ── Datasets ────────────────────────────────────────────────────────────────

function activityTable(rows: readonly ActivityRow[], level: ExportLevel, context: ExportContext): ExportTable {
  const header = [...COLUMNS.activity[level]];
  if (level === "aggregated") {
    const result = aggregate(
      rows,
      (r) => [monthKeyOf(r.admissionDate), r.type, exportAgeBand(r.birthDate, r.admissionDate), r.gender],
      () => [],
      (r) => r.patientId,
      round2
    );
    return { header, ...result, excludedSensitive: 0 };
  }
  const table = rows.map((r): Cell[] => [
    monthKeyOf(r.admissionDate),
    pseudonym(context.key, "patient", r.patientId),
    pseudonym(context.key, "stay", r.stayId),
    r.type,
    r.status,
    r.department ?? NONE,
    exportAgeBand(r.birthDate, r.admissionDate),
    r.gender,
    r.dischargeDate ? Math.max(0, Math.floor((r.dischargeDate.getTime() - r.admissionDate.getTime()) / DAY_MS)) : null,
  ]);
  return { header, rows: table.sort(compareCells), suppressedCells: 0, excludedSensitive: 0 };
}

function morbidityTable(rows: readonly MorbidityRow[], level: ExportLevel, context: ExportContext): ExportTable {
  const header = [...COLUMNS.morbidity[level]];
  // The level decides first: a detailed export never carries a sensitive diagnosis, whoever
  // asks for it.
  const keepSensitive = level === "aggregated" && context.includeSensitiveAggregates;
  const kept = keepSensitive ? rows : rows.filter((r) => !isSensitiveIcd10(r.icd10Code));
  const excludedSensitive = rows.length - kept.length;

  if (level === "aggregated") {
    const result = aggregate(
      kept,
      (r) => [monthKeyOf(r.recordedAt), r.icd10Code, r.icd10Label ?? NONE, exportAgeBand(r.birthDate, r.recordedAt), r.gender],
      () => [],
      (r) => r.patientId,
      round2
    );
    return { header, ...result, excludedSensitive };
  }
  const table = kept.map((r): Cell[] => [
    monthKeyOf(r.recordedAt),
    pseudonym(context.key, "patient", r.patientId),
    r.stayId ? pseudonym(context.key, "stay", r.stayId) : NONE,
    r.icd10Code,
    r.icd10Label ?? NONE,
    r.context,
    r.kind,
    r.isNewCase ? "yes" : "no",
    r.isSuspected ? "yes" : "no",
    exportAgeBand(r.birthDate, r.recordedAt),
    r.gender,
  ]);
  return { header, rows: table.sort(compareCells), suppressedCells: 0, excludedSensitive };
}

const patientAmount = (r: BillingRow) => r.amount - r.payerAmount - r.exemptionAmount;

function billingTable(rows: readonly BillingRow[], level: ExportLevel, context: ExportContext): ExportTable {
  const header = [...COLUMNS.billing[level]];
  if (level === "aggregated") {
    const result = aggregate(
      rows,
      (r) => [monthKeyOf(r.createdAt), r.sourceType, billingAgeBand(r), r.gender ?? UNKNOWN],
      (r) => [r.amount, r.payerAmount, r.exemptionAmount, patientAmount(r)],
      (r) => r.patientId,
      round2
    );
    return { header, ...result, excludedSensitive: 0 };
  }
  const table = rows.map((r): Cell[] => [
    monthKeyOf(r.createdAt),
    pseudonym(context.key, "patient", r.patientId),
    r.stayId ? pseudonym(context.key, "stay", r.stayId) : NONE,
    r.sourceType,
    round2(r.amount),
    round2(r.payerAmount),
    round2(r.exemptionAmount),
    round2(patientAmount(r)),
    billingAgeBand(r),
    r.gender ?? UNKNOWN,
  ]);
  return { header, rows: table.sort(compareCells), suppressedCells: 0, excludedSensitive: 0 };
}

function consumptionTable(rows: readonly ConsumptionRow[], level: ExportLevel): ExportTable {
  const header = [...COLUMNS.consumption[level]];
  const dimensionsOf = (r: ConsumptionRow) => [monthKeyOf(r.occurredAt), r.article, r.category ?? NONE, r.articleType ?? NONE, r.unit ?? NONE, r.movementType];
  if (level === "aggregated") {
    // No patient here, hence no small-cell rule.
    const result = aggregate(rows, dimensionsOf, (r) => [r.quantity], null, round3);
    return { header, ...result, excludedSensitive: 0 };
  }
  const table = rows.map((r): Cell[] => [...dimensionsOf(r), round3(r.quantity)]);
  return { header, rows: table.sort(compareCells), suppressedCells: 0, excludedSensitive: 0 };
}

export function buildExportTable(input: DatasetRows, level: ExportLevel, context: ExportContext): ExportTable {
  switch (input.dataset) {
    case "activity":
      return activityTable(input.rows, level, context);
    case "morbidity":
      return morbidityTable(input.rows, level, context);
    case "billing":
      return billingTable(input.rows, level, context);
    case "consumption":
      return consumptionTable(input.rows, level);
  }
}
