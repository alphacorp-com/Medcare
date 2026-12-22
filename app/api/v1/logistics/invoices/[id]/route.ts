import { NextResponse } from "next/server";
import { getInvoice } from "@/lib/logistics/finance";
import { logisticsGuard } from "@/lib/logistics/guard";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const found = id ? await getInvoice(guard.tenantId, id) : null;
    if (!found) return NextResponse.json({ error: "invoice_not_found", success: false }, { status: 404 });
    return NextResponse.json({ data: found, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/invoices/[id]]", error);
    return NextResponse.json({ error: "Failed to fetch invoice", success: false }, { status: 500 });
  }
}
