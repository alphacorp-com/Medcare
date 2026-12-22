import { NextResponse } from "next/server";
import { getConsumption } from "@/lib/logistics/consumption";
import { logisticsGuard } from "@/lib/logistics/guard";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const found = id ? await getConsumption(guard.tenantId, id) : null;
    if (!found) return NextResponse.json({ error: "declaration_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: found, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/consumptions/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch consumption declaration", success: false }, { status: 500 });
  }
}
