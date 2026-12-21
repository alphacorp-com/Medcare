import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { logisticsGuard } from "@/lib/logistics/guard";

// ── GET /api/v1/logistics/depots ────────────────────────────────────────────
// Active depots with their role; the central store first.
export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const data = await prisma.storageLocation.findMany({
      where: { tenantId: guard.tenantId, isActive: true },
      orderBy: [{ isCentral: "desc" }, { name: "asc" }],
      select: { id: true, code: true, name: true, isCentral: true, isTracked: true },
    });
    return NextResponse.json({ data, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/depots]", error);
    return NextResponse.json({ error: "Failed to fetch depots", success: false }, { status: 500 });
  }
}
