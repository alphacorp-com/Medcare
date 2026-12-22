import { NextResponse } from "next/server";
import { createEquipment, listEquipment } from "@/lib/logistics/equipment";
import { parseEquipment } from "@/lib/logistics/equipment-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { EQUIPMENT_STATUSES } from "@/lib/programs/input";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/equipment?search=&status=&locationId= ─────────────
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const params = new URL(request.url).searchParams;
    const status = params.get("status");
    const locationId = params.get("locationId");
    if (status && !EQUIPMENT_STATUSES.some((s) => s === status)) return badInput("invalid_status");
    if (locationId && !uuid(locationId)) return badInput("invalid_location");
    const data = await listEquipment(guard.tenantId, { search: params.get("search") ?? undefined, status: status ?? undefined, locationId: locationId ?? undefined });
    return NextResponse.json({ data, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/equipment]", error);
    return NextResponse.json({ error: "Failed to fetch equipment", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/equipment ── adds a piece of equipment to the registry
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseEquipment(body, { partial: false });
    if (!parsed.ok) return badInput(parsed.error);
    return NextResponse.json({ data: await createEquipment(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/equipment]", error);
    return NextResponse.json({ error: "Failed to save equipment", success: false }, { status: 500 });
  }
}
