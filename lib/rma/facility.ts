// Which national monthly report (RMA) a facility files, and whether MedCare can produce it. Pure,
// unit-tested in facility.test.ts; also used by the screens. Database side: assignments.ts.
//
// Category → form: MINSANTE, « Guide national de revue de la qualité des données » (March 2017),
// p. 10. It is only the PROPOSED form: the health district decides, so an administrator may choose
// another one.

export const FACILITY_CATEGORIES = [
  "general_hospital",
  "central_hospital",
  "regional_hospital",
  "district_hospital",
  "cma",
  "csi",
  "other",
] as const;
export type FacilityCategory = (typeof FACILITY_CATEGORIES)[number];

export const RMA_TYPES = ["rma1", "rma2", "rma3"] as const;
export type RmaType = (typeof RMA_TYPES)[number];

// Forms MedCare can fill in today. Add a type here only once its official form is implemented:
// everything else (screens, DHIS2 gate) follows.
export const AVAILABLE_RMA_TYPES: readonly RmaType[] = ["rma3"];

const PROPOSED_RMA: Record<FacilityCategory, RmaType | null> = {
  general_hospital: "rma1",
  central_hospital: "rma1",
  regional_hospital: "rma1",
  district_hospital: "rma2",
  cma: "rma2",
  csi: "rma3",
  other: null, // to be asked to the district
};

export const proposedRmaType = (category: FacilityCategory): RmaType | null => PROPOSED_RMA[category];

export interface RmaAssignment {
  category: FacilityCategory;
  rmaType: RmaType;
  // First month ("YYYYMM") the choice applies to.
  effectiveFrom: string;
  createdAt: Date;
}

// The choice in force for a month: the latest effective month not after it; for the same effective
// month, the last one recorded (the history is append-only, a correction is a new line).
export function assignmentFor<A extends RmaAssignment>(assignments: readonly A[], period: string): A | null {
  let current: A | null = null;
  for (const a of assignments) {
    if (a.effectiveFrom > period) continue;
    if (
      !current ||
      a.effectiveFrom > current.effectiveFrom ||
      (a.effectiveFrom === current.effectiveFrom && a.createdAt.getTime() > current.createdAt.getTime())
    ) current = a;
  }
  return current;
}

export type RmaBlock = "rma_type_not_configured" | "rma_type_not_available";

// Why the report of a month must not leave MedCare, or null when it may. Only the RMA3 exists: sent
// for a facility that files another form, its figures would land in the wrong national data set.
export function rmaBlock(assignment: Pick<RmaAssignment, "rmaType"> | null): RmaBlock | null {
  if (!assignment) return "rma_type_not_configured";
  return AVAILABLE_RMA_TYPES.includes(assignment.rmaType) ? null : "rma_type_not_available";
}

// Validated months whose form a new choice would change. A month never covered by any choice is not
// in the list: the first choice must be able to cover months already validated.
export function validatedMonthsChanged(assignments: readonly RmaAssignment[], next: RmaAssignment, validatedPeriods: readonly string[]): string[] {
  const after = [...assignments, next];
  return validatedPeriods
    .filter((period) => {
      const before = assignmentFor(assignments, period);
      return before !== null && before.rmaType !== assignmentFor(after, period)?.rmaType;
    })
    .sort();
}

// ── Input ───────────────────────────────────────────────────────────────────

export const monthOf = (date: Date, offset = 0): string => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

// A change of category is known a few months ahead at most; beyond, it is a typo.
const MAX_MONTHS_AHEAD = 12;
const FIRST_MONTH = "200001";

export type RmaInputError = "invalid_body" | "invalid_category" | "invalid_rma_type" | "invalid_effective_from";
export type RmaInput = Pick<RmaAssignment, "category" | "rmaType" | "effectiveFrom">;

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => typeof value === "string" && (values as readonly string[]).includes(value);

export function parseRmaInput(body: unknown, now = new Date()): { ok: true; value: RmaInput } | { ok: false; error: RmaInputError } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "invalid_body" };
  const { category, rmaType, effectiveFrom } = body as Record<string, unknown>;
  if (!isOneOf(FACILITY_CATEGORIES, category)) return { ok: false, error: "invalid_category" };
  if (!isOneOf(RMA_TYPES, rmaType)) return { ok: false, error: "invalid_rma_type" };
  if (
    typeof effectiveFrom !== "string" ||
    !/^\d{4}(0[1-9]|1[0-2])$/.test(effectiveFrom) ||
    effectiveFrom < FIRST_MONTH ||
    effectiveFrom > monthOf(now, MAX_MONTHS_AHEAD)
  ) return { ok: false, error: "invalid_effective_from" };
  return { ok: true, value: { category, rmaType, effectiveFrom } };
}
