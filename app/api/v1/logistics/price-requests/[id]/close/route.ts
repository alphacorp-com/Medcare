import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { closePriceRequest } from "@/lib/logistics/quotes";
import { purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

// ── POST /api/v1/logistics/price-requests/:id/close ──
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "request_not_found", success: false }, { status: 404 });
    await closePriceRequest(guard, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/price-requests/:id/close]", error);
    return NextResponse.json({ error: "Failed to close price request", success: false }, { status: 500 });
  }
}
