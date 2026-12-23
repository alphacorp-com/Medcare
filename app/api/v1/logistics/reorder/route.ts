import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { reorderProposals } from "@/lib/logistics/reorder";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/reorder?supplierId= ── articles of a supplier to reorder (suggestion only)
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const supplierId = uuid(new URL(request.url).searchParams.get("supplierId"));
    if (!supplierId) return NextResponse.json({ error: "invalid_supplier", success: false }, { status: 400 });
    return NextResponse.json({ data: await reorderProposals(guard.tenantId, supplierId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/reorder]", error);
    return NextResponse.json({ error: "Failed to compute the proposals", success: false }, { status: 500 });
  }
}
