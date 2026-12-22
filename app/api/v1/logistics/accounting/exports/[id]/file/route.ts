import { NextResponse } from "next/server";
import { exportFile } from "@/lib/logistics/accounting";
import { logisticsGuard } from "@/lib/logistics/guard";
import { uuid } from "@/lib/stock/input";

// ── GET /api/v1/logistics/accounting/exports/:id/file ── the CSV as generated (UTF-8 with BOM for Excel and Sage)
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    const file = id ? await exportFile(guard.tenantId, id) : null;
    if (!file) return NextResponse.json({ error: "export_not_found", success: false }, { status: 404 });
    return new NextResponse("\uFEFF" + file.content, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[GET /api/v1/logistics/accounting/exports/[id]/file]", error);
    return NextResponse.json({ error: "Failed to fetch export", success: false }, { status: 500 });
  }
}
