import { NextResponse } from "next/server";
import { purchasingFailure } from "@/lib/logistics/purchasing-http";
import { ServicesError } from "@/lib/logistics/services-core";

// Business refusals of the services modules become 4xx with a stable code (and the offending line
// when there is one); stock refusals (insufficient stock…) go through purchasingFailure; anything
// else is rethrown to the route's 500. 404: not here. 403: not allowed for this user. 409: the
// current state does not allow it. 422: the body points at something this facility does not have.
const NOT_FOUND = ["request_not_found", "declaration_not_found", "count_not_found", "invoice_not_found", "order_not_found", "export_not_found", "equipment_not_found", "key_not_found", "catalog_entry_not_found", "barcode_not_found"];
const CONFLICT = ["invalid_status", "count_in_progress", "duplicate_invoice", "over_payment", "accounting_not_configured", "nothing_to_export", "already_exported", "duplicate_code", "duplicate_article", "too_many_keys", "barcode_taken"];

export function servicesFailure(error: unknown): NextResponse | null {
  if (error instanceof ServicesError) {
    const status = NOT_FOUND.includes(error.code) ? 404 : error.code === "not_requester" ? 403 : CONFLICT.includes(error.code) ? 409 : 422;
    return NextResponse.json({ error: error.code, ...(error.line === undefined ? {} : { line: error.line }), success: false }, { status });
  }
  return purchasingFailure(error);
}
