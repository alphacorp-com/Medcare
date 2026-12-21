"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { ApiError } from "@/lib/api-client";

// Error codes the Logistics routes answer with, translated under logistics.errors.
const KNOWN_ERRORS = [
  "module_not_licensed",
  "invalid_name",
  "invalid_units_per_package",
  "packaging_name_taken",
  "invalid_depot_role",
  "central_depot_is_tracked",
  "invalid_field",
  "invalid_threshold",
  "unknown_supplier",
  "unknown_storage_location",
] as const;

export function useLogisticsError() {
  const t = useTranslations("logistics.errors");
  return (error: unknown): string => {
    const code = KNOWN_ERRORS.find((known) => error instanceof ApiError && error.message === known);
    return t(code ?? "unknown");
  };
}

// Loading, failure or empty list; null when there is something to show.
export function QueryState({ isLoading, error, isEmpty, emptyLabel }: { isLoading: boolean; error: unknown; isEmpty: boolean; emptyLabel: string }) {
  const message = useLogisticsError();
  if (isLoading) return <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>;
  if (error) return <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">{message(error)}</p>;
  if (isEmpty) return <p className="rounded border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">{emptyLabel}</p>;
  return null;
}
