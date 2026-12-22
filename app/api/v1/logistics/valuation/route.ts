import { NextResponse } from "next/server";
import { valuation } from "@/lib/logistics/finance";
import { logisticsGuard } from "@/lib/logistics/guard";

// ── GET /api/v1/logistics/valuation ── stock valued at the weighted-average cost
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await valuation(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/valuation]", error);
    return NextResponse.json({ error: "Failed to compute valuation", success: false }, { status: 500 });
  }
}
