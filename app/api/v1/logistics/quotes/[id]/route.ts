import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { getQuote } from "@/lib/logistics/quotes";
import { uuid } from "@/lib/stock/input";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const found = id ? await getQuote(guard.tenantId, id) : null;
    if (!found) return NextResponse.json({ error: "quote_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: found, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/quotes/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch quote", success: false }, { status: 500 });
  }
}
