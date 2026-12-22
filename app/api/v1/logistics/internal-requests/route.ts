import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { createInternalRequest, listInternalRequests } from "@/lib/logistics/internal-requests";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { parseInternalRequest } from "@/lib/logistics/services-input";

const STATUSES = ["submitted", "approved", "served", "rejected", "cancelled"];

// ── GET /api/v1/logistics/internal-requests?status= ─────────────────────────
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const status = new URL(request.url).searchParams.get("status");
    if (status && !STATUSES.includes(status)) return badInput("invalid_body");
    return NextResponse.json({ data: await listInternalRequests(guard.tenantId, { status: status ?? undefined }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/internal-requests]", error);
    return NextResponse.json({ error: "Failed to fetch internal requests", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/internal-requests ────────────────────────────────
// A service asks the store (central store unless `fromLocationId` says otherwise).
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseInternalRequest(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await createInternalRequest(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/internal-requests]", error);
    return NextResponse.json({ error: "Failed to create internal request", success: false }, { status: 500 });
  }
}
