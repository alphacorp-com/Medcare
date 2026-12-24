import { NextResponse } from "next/server";
import { addBarcode, listBarcodes, parseBarcode } from "@/lib/logistics/barcodes";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/barcodes?itemId= ── the codes of an article
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const itemId = uuid(new URL(request.url).searchParams.get("itemId"));
    if (!itemId) return badInput("invalid_article");
    return NextResponse.json({ data: await listBarcodes(guard.tenantId, itemId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/barcodes]", error);
    return NextResponse.json({ error: "Failed to fetch barcodes", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/barcodes ── ties a code to an article (and packaging): `update` right
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseBarcode(body);
    if (!parsed.ok) return badInput(parsed.error);
    return NextResponse.json({ data: await addBarcode(guard, parsed.value), success: true }, { status: 201 });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/barcodes]", error);
    return NextResponse.json({ error: "Failed to save barcode", success: false }, { status: 500 });
  }
}
