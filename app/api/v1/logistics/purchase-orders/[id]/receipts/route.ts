import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { receiveAgainstOrder } from "@/lib/logistics/purchasing";
import { parseOrderReceipt } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

// ── POST /api/v1/logistics/purchase-orders/:id/receipts ─────────────────────
// A delivery against an approved order (partial deliveries allowed).
export async function POST(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "order_not_found", success: false }, { status: 404 });
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseOrderReceipt(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    const receipt = await receiveAgainstOrder(guard, id, parsed.value);
    return NextResponse.json({ data: receipt, success: true }, { status: 201 });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/purchase-orders/[id]/receipts]", error);
    return NextResponse.json({ error: "Failed to record receipt", success: false }, { status: 500 });
  }
}
