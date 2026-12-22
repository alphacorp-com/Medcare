import { NextResponse } from "next/server";
import { getEquipment, updateEquipment } from "@/lib/logistics/equipment";
import { parseEquipment } from "@/lib/logistics/equipment-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "equipment_not_found", success: false }, { status: 404 });

// ── GET /api/v1/logistics/equipment/:id
export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return notFound();
    return NextResponse.json({ data: await getEquipment(guard.tenantId, id), success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[GET /api/v1/logistics/equipment/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch equipment", success: false }, { status: 500 });
  }
}

// ── PATCH /api/v1/logistics/equipment/:id ── any field; a retired piece stays in the registry
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return notFound();
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseEquipment(body, { partial: true });
    if (!parsed.ok) return badInput(parsed.error);
    await updateEquipment(guard, id, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[PATCH /api/v1/logistics/equipment/[id]]", error);
    return NextResponse.json({ error: "Failed to update equipment", success: false }, { status: 500 });
  }
}
