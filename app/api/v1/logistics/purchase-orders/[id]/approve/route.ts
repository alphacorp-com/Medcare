import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { approveOrder } from "@/lib/logistics/purchasing";
import { purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

// ── POST /api/v1/logistics/purchase-orders/:id/approve ──
export async function POST(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "order_not_found", success: false }, { status: 404 });

    await approveOrder(guard, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/purchase-orders/[id]/approve]", error);
    return NextResponse.json({ error: "Failed to approve purchase order", success: false }, { status: 500 });
  }
}
