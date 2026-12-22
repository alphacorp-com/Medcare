import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { getCount, recordCounts } from "@/lib/logistics/inventory";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { parseCountEntries } from "@/lib/logistics/services-input";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const found = id ? await getCount(guard.tenantId, id) : null;
    if (!found) return NextResponse.json({ error: "count_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: found, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/counts/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch inventory", success: false }, { status: 500 });
  }
}

// ── PATCH ── { lines: [{ lineId, countedQuantity | null }] }: enters the counts of an open inventory
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "count_not_found", success: false }, { status: 404 });
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseCountEntries(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    await recordCounts(guard, id, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[PATCH /api/v1/logistics/counts/[id]]", error);
    return NextResponse.json({ error: "Failed to record counts", success: false }, { status: 500 });
  }
}
