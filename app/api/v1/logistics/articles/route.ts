import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parsePagination } from "@/lib/pagination";
import { logisticsGuard } from "@/lib/logistics/guard";

// ── GET /api/v1/logistics/articles?search=&page=&pageSize= ──────────────────
// The catalogue, for people who hold Logistics rights but not Pharmacy ones.
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const { searchParams } = new URL(request.url);
    const { page, pageSize, skip, take } = parsePagination(searchParams);
    const search = searchParams.get("search")?.trim().slice(0, 100);
    const where = {
      tenantId: guard.tenantId,
      isActive: true,
      ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}),
    };
    const [data, total] = await Promise.all([
      prisma.medicationInventory.findMany({ where, orderBy: { name: "asc" }, skip, take, select: { id: true, name: true, unit: true, category: true } }),
      prisma.medicationInventory.count({ where }),
    ]);
    return NextResponse.json({ data, total, page, pageSize, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/articles]", error);
    return NextResponse.json({ error: "Failed to fetch articles", success: false }, { status: 500 });
  }
}
