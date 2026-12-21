import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { listSupplierPrices } from "@/lib/logistics/supplier-prices";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/supplier-prices?supplierId= ───────────────────────
// Last known price of each article at a supplier: a suggestion when ordering.
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const raw = new URL(request.url).searchParams.get("supplierId");
    const supplierId = raw ? uuid(raw) : null;
    if (raw && !supplierId) return NextResponse.json({ error: "invalid_supplier", success: false }, { status: 400 });
    return NextResponse.json({ data: await listSupplierPrices(guard.tenantId, { supplierId: supplierId ?? undefined }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/supplier-prices]", error);
    return NextResponse.json({ error: "Failed to fetch supplier prices", success: false }, { status: 500 });
  }
}
