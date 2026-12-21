import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { createQuote, listQuotes } from "@/lib/logistics/quotes";
import { parseQuote } from "@/lib/logistics/quotes-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";

const STATUSES = ["received", "accepted", "rejected"];

// ── GET /api/v1/logistics/quotes?status= ────────────────────────────────────
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const status = new URL(request.url).searchParams.get("status");
    if (status && !STATUSES.includes(status)) return badInput("invalid_body");
    return NextResponse.json({ data: await listQuotes(guard.tenantId, { status: status ?? undefined }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/quotes]", error);
    return NextResponse.json({ error: "Failed to fetch quotes", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/quotes ───────────────────────────────────────────
// Records a quote received from a supplier.
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseQuote(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await createQuote(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/quotes]", error);
    return NextResponse.json({ error: "Failed to create quote", success: false }, { status: 500 });
  }
}
