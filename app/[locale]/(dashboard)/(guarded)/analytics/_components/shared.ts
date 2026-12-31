"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "@/lib/api-client";

// Error codes of the /api/v1/analytics routes (lib/analytics/errors.ts): translated when known.
const KNOWN_CODES = new Set([
  "invalid_dataset",
  "invalid_level",
  "invalid_period",
  "period_too_long",
  "period_in_future",
  "invalid_months",
  "export_too_large",
  "too_many_exports",
  "pseudonym_key_unreadable",
]);

export function useAnalyticsError() {
  const t = useTranslations("analytics.errors");
  return (error: unknown): string => {
    const code = error instanceof ApiError || error instanceof Error ? error.message : String(error);
    if (KNOWN_CODES.has(code)) return t(code);
    // A permission refusal already comes as a full bilingual sentence.
    if (error instanceof ApiError && error.status === 403) return error.message;
    return t("generic");
  };
}

export const selectClass = "h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:opacity-50";

export interface Series {
  key: string;
  label: string | null;
  values: number[];
  total: number;
}

export interface Trends {
  months: string[];
  stays: Series[];
  diagnoses: Series[];
  billing: Series[];
  consumption: Series[];
}
