import { NextResponse } from "next/server";
import { invoiceableLines } from "@/lib/logistics/finance";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/invoices/order-lines?orderId= ── what each line of an order allows to bill now
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const orderId = uuid(new URL(request.url).searchParams.get("orderId"));
    if (!orderId) return badInput("invalid_order");
    return NextResponse.json({ data: await invoiceableLines(guard.tenantId, orderId), success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[GET /api/v1/logistics/invoices/order-lines]", error);
    return NextResponse.json({ error: "Failed to fetch order lines", success: false }, { status: 500 });
  }
}
