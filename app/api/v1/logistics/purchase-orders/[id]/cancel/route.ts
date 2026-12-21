import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { cancelOrder } from "@/lib/logistics/purchasing";
import { parseCloseReason } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

// ── POST /api/v1/logistics/purchase-orders/:id/cancel ──
export async function POST(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "order_not_found", success: false }, { status: 404 });
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const reason = parseCloseReason(body);
    if (!reason.ok) return badInput(reason.error);
    await cancelOrder(guard, id, reason.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/purchase-orders/[id]/cancel]", error);
    return NextResponse.json({ error: "Failed to cancel purchase order", success: false }, { status: 500 });
  }
}
