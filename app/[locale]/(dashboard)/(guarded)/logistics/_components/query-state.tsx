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
  "supplier_not_found",
  "supplier_inactive",
  "article_not_found",
  "packaging_not_found",
  "order_not_found",
  "invalid_status",
  "order_line_not_found",
  "over_receipt",
  "location_not_found",
  "central_store_missing",
  "invalid_lines",
  "too_many_lines",
  "invalid_quantity",
  "invalid_unit_price",
  "invalid_lot_number",
  "invalid_expiry_date",
  "reason_required",
  "duplicate_order_line",
  "lot_expiry_mismatch",
  "invalid_supplier",
  "invalid_article",
  "receipt_not_found",
  "request_not_found",
  "quote_not_found",
  "quote_expired",
  "invalid_suppliers",
  "invalid_request",
  "invalid_reference",
  "invalid_expected_date",
  "invalid_location",
  "declaration_not_found",
  "count_not_found",
  "count_line_not_found",
  "not_requester",
  "line_mismatch",
  "over_approval",
  "over_serving",
  "nothing_approved",
  "nothing_served",
  "depot_not_tracked",
  "central_depot_forbidden",
  "count_in_progress",
  "empty_depot",
  "invalid_line",
  "duplicate_line",
  "insufficient_stock",
  "invalid_date",
  "future_date",
  "invalid_notes",
  "invalid_reason",
  "lot_not_found",
  "same_location",
  "invalid_article_type",
  "invoice_not_found",
  "order_not_invoiceable",
  "order_supplier_mismatch",
  "total_mismatch",
  "duplicate_invoice",
  "discrepancy_reason_required",
  "over_payment",
  "invalid_order",
  "invalid_order_line",
  "reference_required",
  "invalid_due_date",
  "invalid_tax",
  "invalid_total",
  "invalid_amount",
  "invalid_method",
  "invalid_account",
  "invalid_journal",
  "invalid_csv_option",
  "invalid_format",
  "accounting_not_configured",
  "nothing_to_export",
  "already_exported",
  "entry_unbalanced",
  "export_not_found",
  "invalid_code",
  "invalid_type",
  "invalid_label",
  "invalid_text",
  "invalid_cost",
  "invalid_exam",
  "invalid_key_name",
  "invalid_expiry",
  "duplicate_code",
  "equipment_not_found",
  "catalog_entry_not_found",
  "duplicate_article",
  "key_not_found",
  "too_many_keys",
  "rate_limited",
  "invalid_barcode",
  "barcode_taken",
  "barcode_not_found",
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
