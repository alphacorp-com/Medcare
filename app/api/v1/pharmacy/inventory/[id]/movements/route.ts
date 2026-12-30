import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission } from "@/lib/permissions";
import { listArticleMovements, recordArticleMovement } from "@/lib/stock/movement-request";
import { isLogisticsActive } from "@/lib/logistics/guard";
import { pharmacyMovementKinds } from "@/lib/stock/pharmacy-scope";

// ── GET /api/v1/pharmacy/inventory/:id/movements?page=&pageSize= ───────────
// The article's lots still in stock per depot (FEFO order, expired ones flagged), its open
// multi-dose vials and its stock journal, most recent first, paged.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_PHARMACY", "read");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }
    const tenantId = session.user.tenantId;
    if (!tenantId) {
      return NextResponse.json({ error: "A facility account is required", success: false }, { status: 403 });
    }
    const { id } = await params;

    return await listArticleMovements(tenantId, id, new URL(request.url).searchParams);
  } catch (error) {
    console.error("[GET /api/v1/pharmacy/inventory/:id/movements]", error);
    return NextResponse.json({ error: "Failed to fetch stock movements", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/pharmacy/inventory/:id/movements ───────────────────────────
// Body: { kind: "receipt", locationId?, lotNumber, expiryDate?, quantity, unitCost?, supplierId?, reason?, occurredAt? }
//     | { kind: "loss", type: "expired"|"damaged"|"lost", lotId? | locationId?, quantity, reason, occurredAt? }
//     | { kind: "transfer", lotId, toLocationId, quantity, reason?, occurredAt? }
//     | { kind: "count", lotId, countedQuantity, reason }
// locationId defaults to the article's dispensing depot.
// Every quantity is validated server-side and applied by lib/stock in one transaction.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_PHARMACY", "update");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }
    const tenantId = session.user.tenantId;
    if (!tenantId) {
      return NextResponse.json({ error: "A facility account is required", success: false }, { status: 403 });
    }
    const { id } = await params;
    // With Logistics, the Pharmacy only records losses (docs/adr/0007).
    const kinds = pharmacyMovementKinds(await isLogisticsActive(tenantId));
    return await recordArticleMovement({ tenantId, userId: session.user.id }, id, request, undefined, kinds);
  } catch (error) {
    console.error("[POST /api/v1/pharmacy/inventory/:id/movements]", error);
    return NextResponse.json({ error: "Failed to record stock movement", success: false }, { status: 500 });
  }
}
