import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { listRecipes } from "@/lib/logistics/recipes";

// ── GET /api/v1/logistics/recipes ── the laboratory's exams with what each one consumes
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await listRecipes(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/recipes]", error);
    return NextResponse.json({ error: "Failed to fetch recipes", success: false }, { status: 500 });
  }
}
