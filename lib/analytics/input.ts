// Request parsing of the "Data and trends" routes. Pure, unit-tested in input.test.ts.

import { DATASET_IDS, EXPORT_LEVELS, type DatasetId, type ExportLevel } from "@/lib/analytics/datasets";
import type { AnalyticsErrorCode } from "@/lib/analytics/errors";
import { parsePeriod, type Period } from "@/lib/analytics/period";

export interface ExportRequest {
  dataset: DatasetId;
  level: ExportLevel;
  period: Period;
}

// The body of POST /api/v1/analytics/exports: { dataset, level, from, to }.
export function parseExportRequest(body: unknown, now: Date): ExportRequest | AnalyticsErrorCode {
  if (typeof body !== "object" || body === null) return "invalid_dataset";
  const { dataset, level, from, to } = body as Record<string, unknown>;
  if (typeof dataset !== "string" || !(DATASET_IDS as readonly string[]).includes(dataset)) return "invalid_dataset";
  if (typeof level !== "string" || !(EXPORT_LEVELS as readonly string[]).includes(level)) return "invalid_level";
  const period = parsePeriod(from, to, now);
  if (typeof period === "string") return period;
  return { dataset: dataset as DatasetId, level: level as ExportLevel, period };
}

export const TREND_SPANS = [12, 24] as const;
export type TrendSpan = (typeof TREND_SPANS)[number];

// ?months= of GET /api/v1/analytics/trends: 12 when absent.
export function parseTrendSpan(value: string | null): TrendSpan | "invalid_months" {
  if (value === null) return 12;
  const span = TREND_SPANS.find((s) => String(s) === value);
  return span ?? "invalid_months";
}

// "medcare-morbidity-aggregated-2026-01_2026-06.csv": built from validated values only.
export function exportFilename({ dataset, level, period }: ExportRequest): string {
  return `medcare-${dataset}-${level}-${period.from}_${period.to}.csv`;
}
