import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { getInternalRequest } from "@/lib/logistics/internal-requests";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const found = id ? await getInternalRequest(guard.tenantId, id) : null;
    if (!found) return NextResponse.json({ error: "request_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: found, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/internal-requests/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch internal request", success: false }, { status: 500 });
  }
}
