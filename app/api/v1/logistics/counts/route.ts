import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { listCounts, openCount } from "@/lib/logistics/inventory";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { parseCountOpen } from "@/lib/logistics/services-input";

export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await listCounts(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/counts]", error);
    return NextResponse.json({ error: "Failed to fetch inventories", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/counts ── opens the inventory of a depot ─────────
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseCountOpen(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await openCount(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/counts]", error);
    return NextResponse.json({ error: "Failed to open inventory", success: false }, { status: 500 });
  }
}
