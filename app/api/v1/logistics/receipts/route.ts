import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { listReceipts, receiveDirect } from "@/lib/logistics/purchasing";
import { parseDirectReceipt } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";

// ── GET /api/v1/logistics/receipts?withoutOrder=1 ───────────────────────────
// withoutOrder: the report of entries that bypassed the purchase order, with their reason.
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const withoutOrder = new URL(request.url).searchParams.get("withoutOrder") === "1";
    return NextResponse.json({ data: await listReceipts(guard.tenantId, { withoutOrder }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/receipts]", error);
    return NextResponse.json({ error: "Failed to fetch receipts", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/receipts ─────────────────────────────────────────
// Entry without an order (direct purchase, donation, allocation); the reason is required.
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseDirectReceipt(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    const receipt = await receiveDirect(guard, parsed.value);
    return NextResponse.json({ data: receipt, success: true }, { status: 201 });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/receipts]", error);
    return NextResponse.json({ error: "Failed to record receipt", success: false }, { status: 500 });
  }
}
