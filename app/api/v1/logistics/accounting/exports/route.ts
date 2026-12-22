import { NextResponse } from "next/server";
import { createExport, listExports, pending } from "@/lib/logistics/accounting";
import { parseExportRequest } from "@/lib/logistics/accounting-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";

// ── GET /api/v1/logistics/accounting/exports ── past exports and what waits for the next one
export async function GET() {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const [exports, waiting] = await Promise.all([listExports(guard.tenantId), pending(guard.tenantId)]);
    return NextResponse.json({ data: { exports, pending: waiting }, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/accounting/exports]", error);
    return NextResponse.json({ error: "Failed to fetch exports", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/accounting/exports ── { format } takes everything not exported yet
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseExportRequest(body);
    if (!parsed.ok) return badInput(parsed.error);
    return NextResponse.json({ data: await createExport(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/accounting/exports]", error);
    return NextResponse.json({ error: "Failed to export", success: false }, { status: 500 });
  }
}
