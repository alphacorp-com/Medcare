import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parsePagination } from "@/lib/pagination";
import { isExpired } from "@/lib/stock/fefo";
import { parseCount, parseLoss, parseReceipt, parseTransfer } from "@/lib/stock/input";
import { StockError, consumeStock, countLot, receiveStock, stockErrorResponse, transferStock } from "@/lib/stock/movements";
import { MANAGED_BY_LOGISTICS, STOCK_MOVEMENT_KINDS, type StockMovementKind } from "@/lib/stock/pharmacy-scope";
import { plainQuantities } from "@/lib/stock/quantity";

// Reading and recording the movements of one article, shared by the Pharmacy and Logistics
// routes so both apply the same rules. The caller has already checked the session, the module
// and the permission; `tenantId` comes from that session.
// `defaultLocationId`: depot used when the request names none (the article's dispensing depot
// when omitted).

// A depot id from the browser must be one of this tenant's active storage locations.
async function isTenantLocation(tenantId: string, locationId: string | null): Promise<boolean> {
  if (!locationId) return true;
  const location = await prisma.storageLocation.findFirst({ where: { id: locationId, tenantId, isActive: true }, select: { id: true } });
  return Boolean(location);
}

// The article's lots still in stock per depot (FEFO order, expired ones flagged), its open
// multi-dose vials and its stock journal, most recent first, paged.
export async function listArticleMovements(tenantId: string, id: string, searchParams: URLSearchParams, defaultLocationId?: string | null) {
  const item = await prisma.medicationInventory.findFirst({ where: { id, tenantId }, select: { id: true, storageLocationId: true } });
  if (!item) {
    return NextResponse.json({ error: "Inventory item not found", success: false }, { status: 404 });
  }

  const { page, pageSize, skip } = parsePagination(searchParams);
  const now = new Date();
  const [lots, movements, total, openVials] = await Promise.all([
    prisma.stockLot.findMany({
      where: { itemId: id, tenantId, quantity: { gt: 0 } },
      orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { lotNumber: "asc" }],
      select: { id: true, lotNumber: true, expiryDate: true, quantity: true, receivedAt: true, location: { select: { id: true, name: true } } },
    }),
    prisma.stockMovement.findMany({
      where: { itemId: id, tenantId },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      include: { lot: { select: { lotNumber: true } }, location: { select: { name: true } } },
    }),
    prisma.stockMovement.count({ where: { itemId: id, tenantId } }),
    prisma.stockOpenVial.findMany({
      where: { itemId: id, tenantId, closedAt: null, discardAt: { gt: now } },
      orderBy: { openedAt: "asc" },
      select: { id: true, dosesPerVial: true, dosesUsed: true, openedAt: true, discardAt: true, lot: { select: { lotNumber: true } } },
    }),
  ]);

  const userIds = [...new Set(movements.map((m) => m.recordedById))];
  const users = await prisma.tenantUser.findMany({
    where: { tenantId, id: { in: userIds } },
    select: { id: true, fullName: true },
  });
  const userNames = new Map(users.map((u) => [u.id, u.fullName]));

  return NextResponse.json({
    dispensingLocationId: defaultLocationId ?? item.storageLocationId,
    lots: lots.map(({ location, ...lot }) => ({ ...plainQuantities(lot), locationId: location.id, locationName: location.name, isExpired: isExpired(lot.expiryDate, now) })),
    openVials: openVials.map(({ lot, ...vial }) => ({ ...vial, lotNumber: lot.lotNumber, dosesLeft: vial.dosesPerVial - vial.dosesUsed })),
    data: movements.map(({ lot, location, ...m }) => ({
      ...plainQuantities(m),
      unitCost: m.unitCost === null ? null : Number(m.unitCost),
      lotNumber: lot?.lotNumber ?? null,
      locationName: location.name,
      recordedByName: userNames.get(m.recordedById) ?? null,
    })),
    total,
    page,
    pageSize,
    success: true,
  });
}

// Body: { kind: "receipt", locationId?, lotNumber, expiryDate?, quantity, unitCost?, supplierId?, reason?, occurredAt? }
//     | { kind: "loss", type: "expired"|"damaged"|"lost", lotId? | locationId?, quantity, reason, occurredAt? }
//     | { kind: "transfer", lotId, toLocationId, quantity, reason?, occurredAt? }
//     | { kind: "count", lotId, countedQuantity, reason }
// Every quantity is validated server-side and applied by lib/stock in one transaction.
// `allowedKinds`: the kinds this caller may record (all when omitted); another known kind is refused (403).
export async function recordArticleMovement(
  { tenantId, userId }: { tenantId: string; userId: string },
  itemId: string,
  request: Request,
  defaultLocationId?: string | null,
  allowedKinds?: readonly StockMovementKind[]
) {
  const actor = { tenantId, userId };
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body", success: false }, { status: 400 });
  }
  const input = { ...(body as Record<string, unknown>) };
  if (allowedKinds && (STOCK_MOVEMENT_KINDS as readonly unknown[]).includes(input.kind) && !(allowedKinds as readonly unknown[]).includes(input.kind)) {
    return NextResponse.json({ error: MANAGED_BY_LOGISTICS, code: MANAGED_BY_LOGISTICS, success: false }, { status: 403 });
  }
  // Receipts and losses that name no depot go to the caller's default one.
  if (defaultLocationId && (input.kind === "receipt" || (input.kind === "loss" && !input.lotId)) && !input.locationId) {
    input.locationId = defaultLocationId;
  }
  const invalid = (code: string) => NextResponse.json({ error: code, code, success: false }, { status: 400 });

  try {
    if (input.kind === "receipt") {
      const parsed = parseReceipt(input);
      if (!parsed.ok) return invalid(parsed.error);
      if (parsed.value.supplierId) {
        const supplier = await prisma.supplier.findFirst({ where: { id: parsed.value.supplierId, tenantId }, select: { id: true } });
        if (!supplier) return invalid("unknown_supplier");
      }
      if (!(await isTenantLocation(tenantId, parsed.value.locationId))) return invalid("unknown_storage_location");
      const movement = await prisma.$transaction((tx) => receiveStock(tx, { ...actor, itemId, ...parsed.value }));
      return NextResponse.json({ data: plainQuantities(movement), success: true }, { status: 201 });
    }
    if (input.kind === "loss") {
      const parsed = parseLoss(input);
      if (!parsed.ok) return invalid(parsed.error);
      if (!(await isTenantLocation(tenantId, parsed.value.locationId))) return invalid("unknown_storage_location");
      const result = await prisma.$transaction((tx) =>
        consumeStock(tx, { ...actor, itemId, ...parsed.value, sourceType: "stock_loss" })
      );
      return NextResponse.json({ data: result, success: true }, { status: 201 });
    }
    if (input.kind === "transfer") {
      const parsed = parseTransfer(input);
      if (!parsed.ok) return invalid(parsed.error);
      if (!(await isTenantLocation(tenantId, parsed.value.toLocationId))) return invalid("unknown_storage_location");
      const lot = await prisma.$transaction((tx) => transferStock(tx, { ...actor, itemId, ...parsed.value }));
      return NextResponse.json({ data: plainQuantities(lot), success: true }, { status: 201 });
    }
    if (input.kind === "count") {
      const parsed = parseCount(input);
      if (!parsed.ok) return invalid(parsed.error);
      const movement = await prisma.$transaction((tx) => countLot(tx, { ...actor, itemId, ...parsed.value }));
      return NextResponse.json({ data: movement && plainQuantities(movement), success: true }, { status: movement ? 201 : 200 });
    }
    return invalid("invalid_kind");
  } catch (error) {
    if (error instanceof StockError) {
      const { status, body: errorBody } = stockErrorResponse(error);
      return NextResponse.json(errorBody, { status });
    }
    throw error;
  }
}
