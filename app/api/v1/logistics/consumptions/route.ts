import { NextResponse } from "next/server";
import { declareConsumption, listConsumptions } from "@/lib/logistics/consumption";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { parseConsumption } from "@/lib/logistics/services-input";

export async function GET() {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await listConsumptions(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/consumptions]", error);
    return NextResponse.json({ error: "Failed to fetch consumption declarations", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/consumptions ─────────────────────────────────────
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseConsumption(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await declareConsumption(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/consumptions]", error);
    return NextResponse.json({ error: "Failed to declare consumption", success: false }, { status: 500 });
  }
}
