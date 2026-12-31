// Monthly series of the "Data and trends" screen. Pure, unit-tested in series.test.ts.
//
// The series stay inside the facility (they are shown, not exported), so they are not
// small-cell suppressed; sensitive diagnoses still follow MODULE_HIV. They describe what
// happened: nothing here forecasts.

import { isSensitiveIcd10 } from "@/lib/analytics/anonymize";
import type { ActivityRow, BillingRow, ConsumptionRow, MorbidityRow } from "@/lib/analytics/datasets";
import { monthKeyOf, type MonthKey } from "@/lib/analytics/period";

export interface Series {
  key: string;
  // A catalogue label (ICD-10, article name) when the key is not self-explanatory.
  label: string | null;
  // One value per month of the period, in the same order.
  values: number[];
  total: number;
}

export interface Trends {
  months: MonthKey[];
  // Stays opened, by type.
  stays: Series[];
  // Principal diagnoses recorded, the most frequent codes of the period.
  diagnoses: Series[];
  // Amounts billed: total, then the share of payers, exemptions and patients.
  billing: Series[];
  // Quantities issued (dispensed, administered as a vaccine, consumed), the most issued articles.
  consumption: Series[];
}

export const TOP_SERIES = 8;

// Movements that take an article out of the stock because it was used. Losses, transfers
// and corrections are not consumption.
const ISSUE_MOVEMENTS: ReadonlySet<string> = new Set(["dispensing", "vaccination", "consumption"]);

interface Point {
  key: string;
  label: string | null;
  month: MonthKey;
  value: number;
}

// Adds the points up per key and month. Points outside `months` are ignored.
function toSeries(months: readonly MonthKey[], points: Iterable<Point>, round: (value: number) => number): Series[] {
  const monthPosition = new Map(months.map((month, i) => [month, i]));
  const byKey = new Map<string, Series>();
  for (const point of points) {
    const position = monthPosition.get(point.month);
    if (position === undefined) continue;
    let series = byKey.get(point.key);
    if (!series) {
      series = { key: point.key, label: point.label, values: months.map(() => 0), total: 0 };
      byKey.set(point.key, series);
    }
    series.values[position] += point.value;
    series.total += point.value;
  }
  return [...byKey.values()].map((s) => ({ ...s, values: s.values.map(round), total: round(s.total) }));
}

// Largest total first; ties in key order so the result is stable.
const byTotal = (a: Series, b: Series) => b.total - a.total || (a.key < b.key ? -1 : 1);

const whole = (value: number) => Math.round(value);
const round2 = (value: number) => Math.round(value * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

export interface TrendsInput {
  months: readonly MonthKey[];
  activity: readonly ActivityRow[];
  morbidity: readonly MorbidityRow[];
  billing: readonly BillingRow[];
  consumption: readonly ConsumptionRow[];
  // True for a holder of MODULE_HIV.
  includeSensitive: boolean;
}

export function buildTrends(input: TrendsInput): Trends {
  const { months } = input;

  const stays = toSeries(
    months,
    input.activity.map((r) => ({ key: r.type, label: null, month: monthKeyOf(r.admissionDate), value: 1 })),
    whole
  ).sort(byTotal);

  const diagnoses = toSeries(
    months,
    input.morbidity
      .filter((r) => r.kind === "principal" && (input.includeSensitive || !isSensitiveIcd10(r.icd10Code)))
      .map((r) => ({ key: r.icd10Code, label: r.icd10Label, month: monthKeyOf(r.recordedAt), value: 1 })),
    whole
  )
    .sort(byTotal)
    .slice(0, TOP_SERIES);

  const billingPoints = input.billing.flatMap((r) => {
    const month = monthKeyOf(r.createdAt);
    return [
      { key: "amount", label: null, month, value: r.amount },
      { key: "payer_amount", label: null, month, value: r.payerAmount },
      { key: "exemption_amount", label: null, month, value: r.exemptionAmount },
      { key: "patient_amount", label: null, month, value: r.amount - r.payerAmount - r.exemptionAmount },
    ];
  });
  const billingByKey = new Map(toSeries(months, billingPoints, round2).map((s) => [s.key, s]));
  // Fixed order, and always the four series even over an empty period.
  const billing = ["amount", "payer_amount", "exemption_amount", "patient_amount"].map(
    (key) => billingByKey.get(key) ?? { key, label: null, values: months.map(() => 0), total: 0 }
  );

  const consumption = toSeries(
    months,
    input.consumption
      .filter((r) => ISSUE_MOVEMENTS.has(r.movementType))
      // An issue is stored as a negative quantity; a positive one is its cancellation.
      .map((r) => ({ key: r.article, label: r.unit, month: monthKeyOf(r.occurredAt), value: -r.quantity })),
    round3
  )
    .sort(byTotal)
    .slice(0, TOP_SERIES);

  return { months: [...months], stays, diagnoses, billing, consumption };
}
