import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { centralDepotId } from "@/lib/logistics/depots";
import { listArticleMovements, recordArticleMovement } from "@/lib/stock/movement-request";

type Context = { params: Promise<{ id: string }> };

// ── GET /api/v1/logistics/articles/:id/movements ────────────────────────────
// Lots and journal of the article. The default depot is the central store.
export async function GET(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const { id } = await params;
    return await listArticleMovements(guard.tenantId, id, new URL(request.url).searchParams, await centralDepotId(guard.tenantId));
  } catch (error) {
    console.error("[GET /api/v1/logistics/articles/[id]/movements]", error);
    return NextResponse.json({ error: "Failed to fetch stock movements", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/articles/:id/movements ───────────────────────────
// Receipt, loss, transfer or count, for the storekeeper (same body as the pharmacy route).
export async function POST(request: Request, { params }: Context) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const { id } = await params;
    return await recordArticleMovement(guard, id, request, await centralDepotId(guard.tenantId));
  } catch (error) {
    console.error("[POST /api/v1/logistics/articles/[id]/movements]", error);
    return NextResponse.json({ error: "Failed to record stock movement", success: false }, { status: 500 });
  }
}
