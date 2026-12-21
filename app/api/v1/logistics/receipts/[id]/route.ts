import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { getReceipt } from "@/lib/logistics/purchasing";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/receipts/:id ──────────────────────────────────────
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const receipt = id ? await getReceipt(guard.tenantId, id) : null;
    if (!receipt) return NextResponse.json({ error: "receipt_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: receipt, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/receipts/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch receipt", success: false }, { status: 500 });
  }
}
