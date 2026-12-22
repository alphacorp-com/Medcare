import { NextResponse } from "next/server";
import { payables } from "@/lib/logistics/finance";
import { logisticsGuard } from "@/lib/logistics/guard";

// ── GET /api/v1/logistics/payables ── supplier debts and how late they are
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await payables(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/payables]", error);
    return NextResponse.json({ error: "Failed to fetch payables", success: false }, { status: 500 });
  }
}
