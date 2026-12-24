import { NextResponse } from "next/server";
import { internalCode } from "@/lib/logistics/barcodes";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

// ── POST /api/v1/logistics/barcodes/internal ── the article's internal label code, made once: `update` right
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const itemId = uuid(body.itemId);
    if (!itemId) return badInput("invalid_article");
    const packagingId = body.packagingId ? uuid(body.packagingId) : null;
    if (body.packagingId && !packagingId) return badInput("invalid_article");
    return NextResponse.json({ data: await internalCode(guard, itemId, packagingId), success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/barcodes/internal]", error);
    return NextResponse.json({ error: "Failed to make the internal code", success: false }, { status: 500 });
  }
}
