import { NextResponse } from "next/server";
import { removeBarcode } from "@/lib/logistics/barcodes";
import { logisticsGuard } from "@/lib/logistics/guard";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

type Context = { params: Promise<{ id: string }> };

// ── DELETE /api/v1/logistics/barcodes/:id ── `update` right
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "barcode_not_found", success: false }, { status: 404 });
    await removeBarcode(guard, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[DELETE /api/v1/logistics/barcodes/[id]]", error);
    return NextResponse.json({ error: "Failed to remove barcode", success: false }, { status: 500 });
  }
}
