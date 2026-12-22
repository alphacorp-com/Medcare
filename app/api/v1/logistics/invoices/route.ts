import { NextResponse } from "next/server";
import { createInvoice, listInvoices } from "@/lib/logistics/finance";
import { parseInvoice } from "@/lib/logistics/finance-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

const STATUSES = ["recorded", "validated", "partially_paid", "paid", "cancelled"];

// ── GET /api/v1/logistics/invoices?status=&supplierId= ──────────────────────
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const params = new URL(request.url).searchParams;
    const status = params.get("status");
    const supplierId = params.get("supplierId");
    if (status && !STATUSES.includes(status)) return badInput("invalid_body");
    if (supplierId && !uuid(supplierId)) return badInput("invalid_supplier");
    return NextResponse.json({ data: await listInvoices(guard.tenantId, { status: status ?? undefined, supplierId: supplierId ?? undefined }), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/invoices]", error);
    return NextResponse.json({ error: "Failed to fetch invoices", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/invoices ── records a supplier invoice (validation is a separate step)
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseInvoice(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    return NextResponse.json({ data: await createInvoice(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/invoices]", error);
    return NextResponse.json({ error: "Failed to record invoice", success: false }, { status: 500 });
  }
}
