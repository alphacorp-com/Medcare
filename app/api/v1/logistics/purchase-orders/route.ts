import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { createOrder, listOrders } from "@/lib/logistics/purchasing";
import { parseOrder } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody, purchasingFailure } from "@/lib/logistics/purchasing-http";
import { uuid } from "@/lib/stock/input";

const STATUSES = ["draft", "approved", "partially_received", "received", "closed", "cancelled"];

// ── GET /api/v1/logistics/purchase-orders?status=&supplierId= ───────────────
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const params = new URL(request.url).searchParams;
    const status = params.get("status");
    const supplierId = params.get("supplierId");
    if (status && !STATUSES.includes(status)) return badInput("invalid_body");
    if (supplierId && !uuid(supplierId)) return badInput("invalid_supplier");
    return NextResponse.json({ data: await listOrders(guard.tenantId, { status: status ?? undefined, supplierId: supplierId ?? undefined }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/purchase-orders]", error);
    return NextResponse.json({ error: "Failed to fetch purchase orders", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/purchase-orders ──────────────────────────────────
// Creates a draft; approval is a separate step with its own right.
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseOrder(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    const order = await createOrder(guard, parsed.value);
    return NextResponse.json({ data: order, success: true }, { status: 201 });
  } catch (error) {
    const refusal = purchasingFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/purchase-orders]", error);
    return NextResponse.json({ error: "Failed to create purchase order", success: false }, { status: 500 });
  }
}
