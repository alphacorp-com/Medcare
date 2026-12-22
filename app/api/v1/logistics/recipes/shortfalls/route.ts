import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { shortfalls } from "@/lib/logistics/recipes";

// ── GET /api/v1/logistics/recipes/shortfalls ── recipe lines the stock could not cover at validation
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await shortfalls(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/recipes/shortfalls]", error);
    return NextResponse.json({ error: "Failed to fetch shortfalls", success: false }, { status: 500 });
  }
}
