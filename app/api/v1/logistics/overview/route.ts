import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logisticsGuard, LOGISTICS_MODULE } from "@/lib/logistics/guard";
import { overview } from "@/lib/logistics/overview";
import { hasModulePermission } from "@/lib/permissions";

// ── GET /api/v1/logistics/overview ── counters of what needs attention (landing page)
// The approval counters are only returned to a caller holding `validate`.
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const session = await getServerSession(authOptions);
    const includeApprovals = hasModulePermission(session, LOGISTICS_MODULE, "validate");
    return NextResponse.json({ data: await overview(guard.tenantId, { includeApprovals }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/overview]", error);
    return NextResponse.json({ error: "Failed to load the overview", success: false }, { status: 500 });
  }
}
