import { NextResponse } from "next/server";
import { lookupBarcode } from "@/lib/logistics/barcodes";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput } from "@/lib/logistics/purchasing-http";

// ── GET /api/v1/logistics/barcodes/lookup?code= ── what a scan points at (match null when unknown)
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const raw = new URL(request.url).searchParams.get("code") ?? "";
    if (raw.length > 512) return badInput("invalid_barcode");
    const result = await lookupBarcode(guard.tenantId, raw);
    if (!result) return badInput("invalid_barcode");
    return NextResponse.json({ data: result, success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/barcodes/lookup]", error);
    return NextResponse.json({ error: "Failed to look the code up", success: false }, { status: 500 });
  }
}
