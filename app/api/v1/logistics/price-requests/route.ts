import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { createPriceRequest, listPriceRequests } from "@/lib/logistics/quotes";
import { parsePriceRequest } from "@/lib/logistics/quotes-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";

// ── GET /api/v1/logistics/price-requests ────────────────────────────────────
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await listPriceRequests(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/price-requests]", error);
    return NextResponse.json({ error: "Failed to fetch price requests", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/price-requests ───────────────────────────────────
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parsePriceRequest(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await createPriceRequest(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/price-requests]", error);
    return NextResponse.json({ error: "Failed to create price request", success: false }, { status: 500 });
  }
}
