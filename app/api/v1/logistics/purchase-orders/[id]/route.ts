import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { getOrder, updateDraftOrder } from "@/lib/logistics/purchasing";
import { parseOrder } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const order = id ? await getOrder(guard.tenantId, id) : null;
    if (!order) return NextResponse.json({ error: "order_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: order, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/purchase-orders/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch purchase order", success: false }, { status: 500 });
  }
}

// ── PATCH: replaces the content of a draft ──────────────────────────────────
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "order_not_found", success: false }, { status: 404 });
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseOrder(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    await updateDraftOrder(guard, id, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[PATCH /api/v1/logistics/purchase-orders/[id]]", error);
    return NextResponse.json({ error: "Failed to update purchase order", success: false }, { status: 500 });
  }
}
