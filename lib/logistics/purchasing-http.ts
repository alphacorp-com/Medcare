import { NextResponse } from "next/server";
import { PurchasingError } from "@/lib/logistics/purchasing";
import type { PurchasingInputError } from "@/lib/logistics/purchasing-input";
import { StockError, stockErrorResponse } from "@/lib/stock/movements";

export const badInput = (error: PurchasingInputError | "invalid_body", line?: number) =>
  NextResponse.json({ error, ...(line === undefined ? {} : { line }), success: false }, { status: 400 });

export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

// Business refusals become 4xx with a stable code; anything else is rethrown to the route's 500.
// 404: the order does not exist here. 409: valid request the current state does not allow.
// 422: the body points at something unknown to this facility.
export function purchasingFailure(error: unknown): NextResponse | null {
  if (error instanceof PurchasingError) {
    const notFound = ["order_not_found", "request_not_found", "quote_not_found"];
    const status = notFound.includes(error.code) ? 404 : ["invalid_status", "over_receipt", "quote_expired"].includes(error.code) ? 409 : 422;
    return NextResponse.json({ error: error.code, ...(error.line === undefined ? {} : { line: error.line }), success: false }, { status });
  }
  if (error instanceof StockError) {
    const { status, body } = stockErrorResponse(error);
    return NextResponse.json(body, { status });
  }
  return null;
}
