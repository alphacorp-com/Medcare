// Purchasing: orders (draft → approved → received/closed/cancelled) and goods receipts.
// Business rules live here; the routes only check rights and parse the body.
// Every stock entry goes through receiveStock (lib/stock/movements.ts), in the same transaction
// as the receipt, so a receipt and its stock commit together or not at all.
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { recordAuditEvent } from "@/lib/audit";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { recordSupplierPrices } from "@/lib/logistics/supplier-prices";
import { costPerStockUnit, orderedUnits, remainingUnits, statusAfterReceipt } from "@/lib/logistics/purchasing-math";
import type { DirectReceiptInput, OrderInput, OrderReceiptInput } from "@/lib/logistics/purchasing-input";
import { receiveStock } from "@/lib/stock/movements";
import { roundQuantity, toQuantity } from "@/lib/stock/quantity";

type Tx = Prisma.TransactionClient;

export type PurchasingErrorCode =
  | "supplier_not_found"
  | "supplier_inactive"
  | "article_not_found"
  | "packaging_not_found"
  | "order_not_found"
  | "request_not_found"
  | "quote_not_found"
  | "quote_expired"
  | "invalid_status"
  | "order_line_not_found"
  | "over_receipt"
  | "location_not_found"
  | "central_store_missing";

export class PurchasingError extends Error {
  constructor(
    readonly code: PurchasingErrorCode,
    readonly line?: number
  ) {
    super(code);
  }
}

export interface Actor {
  tenantId: string;
  userId: string;
}

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

const audit = (actor: Actor, action: string, resourceType: string, resourceId: string, payload: Record<string, unknown>) =>
  recordAuditEvent({ tenantId: actor.tenantId, actorId: actor.userId, actorType: "tenant_user", action, resourceType, resourceId, payload });

// ── Reference data ──────────────────────────────────────────────────────────

export async function activeSupplier(tx: Tx, tenantId: string, supplierId: string) {
  const supplier = await tx.supplier.findFirst({ where: { id: supplierId, tenantId }, select: { id: true, isActive: true } });
  if (!supplier) throw new PurchasingError("supplier_not_found");
  if (!supplier.isActive) throw new PurchasingError("supplier_inactive");
}

// Stock units in one ordered unit (a packaging's content, or 1 without packaging). The article
// and the packaging must belong to the facility, the packaging to that article and be active.
export async function unitsPerPackage(tx: Tx, tenantId: string, lines: { itemId: string; packagingId: string | null }[]): Promise<number[]> {
  const itemIds = [...new Set(lines.map((l) => l.itemId))];
  const items = await tx.medicationInventory.findMany({ where: { tenantId, id: { in: itemIds } }, select: { id: true } });
  const known = new Set(items.map((i) => i.id));
  const packagingIds = lines.flatMap((l) => (l.packagingId ? [l.packagingId] : []));
  const packagings = await tx.articlePackaging.findMany({ where: { tenantId, id: { in: packagingIds }, isActive: true }, select: { id: true, itemId: true, unitsPerPackage: true } });
  const byId = new Map(packagings.map((p) => [p.id, p]));
  return lines.map((line, index) => {
    if (!known.has(line.itemId)) throw new PurchasingError("article_not_found", index);
    if (!line.packagingId) return 1;
    const packaging = byId.get(line.packagingId);
    if (!packaging || packaging.itemId !== line.itemId) throw new PurchasingError("packaging_not_found", index);
    return toQuantity(packaging.unitsPerPackage);
  });
}

async function receivingLocation(tx: Tx, tenantId: string, requested: string | null): Promise<string> {
  // Read through the transaction: the default (central store) must be the one seen by the receipt.
  const location = await tx.storageLocation.findFirst({
    where: { tenantId, isActive: true, ...(requested ? { id: requested } : { isCentral: true }) },
    select: { id: true },
  });
  if (!location) throw new PurchasingError(requested ? "location_not_found" : "central_store_missing");
  return location.id;
}

// ── Orders ──────────────────────────────────────────────────────────────────

async function lineData(tx: Tx, tenantId: string, input: OrderInput) {
  const units = await unitsPerPackage(tx, tenantId, input.lines);
  return input.lines.map((line, index) => ({
    tenantId,
    itemId: line.itemId,
    packagingId: line.packagingId,
    quantity: line.quantity,
    unitsPerPackage: units[index],
    unitPrice: line.unitPrice,
  }));
}

// Draft order, inside the caller's transaction (a quote's acceptance creates its order in the
// same one). `quoteId` links an order to the quote it comes from.
export async function createOrderInTx(tx: Tx, actor: Actor, input: OrderInput, quoteId: string | null = null) {
  await activeSupplier(tx, actor.tenantId, input.supplierId);
  const lines = await lineData(tx, actor.tenantId, input);
  return tx.purchaseOrder.create({
    data: {
      tenantId: actor.tenantId,
      number: await nextDocumentNumber(tx, actor.tenantId, "BC"),
      supplierId: input.supplierId,
      expectedAt: input.expectedAt,
      notes: input.notes,
      createdById: actor.userId,
      quoteId,
      lines: { create: lines },
    },
    select: { id: true, number: true },
  });
}

export async function createOrder(actor: Actor, input: OrderInput) {
  const order = await prisma.$transaction((tx) => createOrderInTx(tx, actor, input), TX_OPTIONS);
  await audit(actor, "logistics.order.create", "PurchaseOrder", order.id, { number: order.number, supplierId: input.supplierId, lines: input.lines.length });
  return order;
}

// Locks the order row so that two approvals, or an approval and a receipt, cannot interleave.
async function lockOrder(tx: Tx, tenantId: string, orderId: string) {
  const rows = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`
    SELECT status::text AS status FROM "tenant_template"."purchase_orders"
    WHERE id = ${orderId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE
  `);
  if (rows.length === 0) throw new PurchasingError("order_not_found");
  return rows[0].status;
}

// An approved order is never edited (cancel and redo): only a draft is.
export async function updateDraftOrder(actor: Actor, orderId: string, input: OrderInput) {
  await prisma.$transaction(async (tx) => {
    if ((await lockOrder(tx, actor.tenantId, orderId)) !== "draft") throw new PurchasingError("invalid_status");
    await activeSupplier(tx, actor.tenantId, input.supplierId);
    const lines = await lineData(tx, actor.tenantId, input);
    await tx.purchaseOrderLine.deleteMany({ where: { orderId, tenantId: actor.tenantId } });
    await tx.purchaseOrder.update({
      where: { id: orderId },
      data: { supplierId: input.supplierId, expectedAt: input.expectedAt, notes: input.notes, lines: { create: lines } },
    });
  }, TX_OPTIONS);
  await audit(actor, "logistics.order.update", "PurchaseOrder", orderId, { lines: input.lines.length });
}

// Approval is its own right (`validate`); the route checks it. Self-approval is allowed and
// traced: the audit row carries both the creator and the approver.
export async function approveOrder(actor: Actor, orderId: string) {
  const order = await prisma.purchaseOrder.findFirst({ where: { id: orderId, tenantId: actor.tenantId }, select: { createdById: true } });
  if (!order) throw new PurchasingError("order_not_found");
  await prisma.$transaction(async (tx) => {
    const changed = await tx.purchaseOrder.updateMany({
      where: { id: orderId, tenantId: actor.tenantId, status: "draft" },
      data: { status: "approved", approvedById: actor.userId, approvedAt: new Date() },
    });
    if (changed.count === 0) throw new PurchasingError("invalid_status");
    // What was ordered becomes the supplier's last known price.
    const lines = await tx.purchaseOrderLine.findMany({ where: { orderId, tenantId: actor.tenantId }, select: { itemId: true, packagingId: true, unitPrice: true } });
    const supplier = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: orderId }, select: { supplierId: true } });
    await recordSupplierPrices(tx, actor.tenantId, supplier.supplierId, lines.map((l) => ({ ...l, unitPrice: toQuantity(l.unitPrice) })), "order");
  }, TX_OPTIONS);
  await audit(actor, "logistics.order.approve", "PurchaseOrder", orderId, { createdById: order.createdById, selfApproved: order.createdById === actor.userId });
}

// A draft, or an approved order nothing was received against, can be cancelled.
export async function cancelOrder(actor: Actor, orderId: string, reason: string) {
  const exists = await prisma.purchaseOrder.count({ where: { id: orderId, tenantId: actor.tenantId } });
  if (!exists) throw new PurchasingError("order_not_found");
  const changed = await prisma.purchaseOrder.updateMany({
    where: { id: orderId, tenantId: actor.tenantId, status: { in: ["draft", "approved"] } },
    data: { status: "cancelled", closedAt: new Date(), closeReason: reason },
  });
  if (changed.count === 0) throw new PurchasingError("invalid_status");
  await audit(actor, "logistics.order.cancel", "PurchaseOrder", orderId, { reason });
}

// Closing short: what is still expected will not come. Only after a first partial receipt.
export async function closeOrder(actor: Actor, orderId: string, reason: string) {
  const exists = await prisma.purchaseOrder.count({ where: { id: orderId, tenantId: actor.tenantId } });
  if (!exists) throw new PurchasingError("order_not_found");
  const changed = await prisma.purchaseOrder.updateMany({
    where: { id: orderId, tenantId: actor.tenantId, status: "partially_received" },
    data: { status: "closed", closedAt: new Date(), closeReason: reason },
  });
  if (changed.count === 0) throw new PurchasingError("invalid_status");
  await audit(actor, "logistics.order.close", "PurchaseOrder", orderId, { reason });
}

// ── Receipts ────────────────────────────────────────────────────────────────

// Delivery against an approved order. The remaining quantity is read under the order lock, so
// two simultaneous deliveries cannot together exceed what was ordered.
export async function receiveAgainstOrder(actor: Actor, orderId: string, input: OrderReceiptInput) {
  const receipt = await prisma.$transaction(async (tx) => {
    const status = await lockOrder(tx, actor.tenantId, orderId);
    if (status !== "approved" && status !== "partially_received") throw new PurchasingError("invalid_status");
    const locationId = await receivingLocation(tx, actor.tenantId, input.locationId);
    const orderLines = await tx.purchaseOrderLine.findMany({ where: { orderId, tenantId: actor.tenantId } });
    const byId = new Map(orderLines.map((l) => [l.id, l]));
    const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: orderId }, select: { supplierId: true } });

    const received = new Map<string, number>();
    const entries = input.lines.map((entry, index) => {
      const line = byId.get(entry.orderLineId);
      if (!line) throw new PurchasingError("order_line_not_found", index);
      const perPackage = toQuantity(line.unitsPerPackage);
      const units = roundQuantity(entry.quantity * perPackage);
      received.set(line.id, roundQuantity((received.get(line.id) ?? 0) + units));
      return { entry, line, perPackage, units };
    });
    for (const [index, { line }] of entries.entries()) {
      const snapshot = { quantity: toQuantity(line.quantity), unitsPerPackage: toQuantity(line.unitsPerPackage), unitPrice: toQuantity(line.unitPrice), receivedUnits: toQuantity(line.receivedUnits) };
      if (received.get(line.id)! > remainingUnits(snapshot)) throw new PurchasingError("over_receipt", index);
    }

    const created = await tx.goodsReceipt.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "BR", input.receivedAt),
        origin: "purchase_order",
        orderId,
        supplierId: order.supplierId,
        locationId,
        reference: input.reference,
        receivedAt: input.receivedAt,
        recordedById: actor.userId,
        lines: {
          create: entries.map(({ entry, line, units }) => ({
            tenantId: actor.tenantId,
            orderLineId: line.id,
            itemId: line.itemId,
            packagingId: line.packagingId,
            lotNumber: entry.lotNumber,
            expiryDate: entry.expiryDate,
            quantity: units,
            unitCost: costPerStockUnit(toQuantity(line.unitPrice), toQuantity(line.unitsPerPackage)),
          })),
        },
      },
      select: { id: true, number: true },
    });

    // Fixed order of locking (by article) so two receipts never wait for each other in a cycle.
    for (const { entry, line, units } of [...entries].sort((a, b) => a.line.itemId.localeCompare(b.line.itemId))) {
      await receiveStock(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        itemId: line.itemId,
        locationId,
        lotNumber: entry.lotNumber,
        expiryDate: entry.expiryDate,
        quantity: units,
        unitCost: costPerStockUnit(toQuantity(line.unitPrice), toQuantity(line.unitsPerPackage)),
        supplierId: order.supplierId,
        occurredAt: input.receivedAt,
        sourceType: "goods_receipt",
        sourceId: created.id,
      });
    }

    const after = orderLines.map((line) => ({
      quantity: toQuantity(line.quantity),
      unitsPerPackage: toQuantity(line.unitsPerPackage),
      unitPrice: toQuantity(line.unitPrice),
      receivedUnits: roundQuantity(toQuantity(line.receivedUnits) + (received.get(line.id) ?? 0)),
    }));
    for (const [lineId, units] of received) {
      await tx.purchaseOrderLine.update({ where: { id: lineId }, data: { receivedUnits: { increment: units } } });
    }
    const next = statusAfterReceipt(after);
    await tx.purchaseOrder.update({ where: { id: orderId }, data: { status: next, ...(next === "received" ? { closedAt: new Date() } : {}) } });
    return { ...created, orderStatus: next };
  }, TX_OPTIONS);
  await audit(actor, "logistics.receipt.create", "GoodsReceipt", receipt.id, { number: receipt.number, origin: "purchase_order", orderId, lines: input.lines.length });
  return receipt;
}

// Entry without an order: urgent purchase, donation, allocation. The reason is mandatory.
export async function receiveDirect(actor: Actor, input: DirectReceiptInput) {
  const receipt = await prisma.$transaction(async (tx) => {
    if (input.supplierId) await activeSupplier(tx, actor.tenantId, input.supplierId);
    const locationId = await receivingLocation(tx, actor.tenantId, input.locationId);
    const perPackage = await unitsPerPackage(tx, actor.tenantId, input.lines);
    const entries = input.lines.map((line, index) => ({
      line,
      units: roundQuantity(line.quantity * perPackage[index]),
      cost: line.unitCost === null ? null : costPerStockUnit(line.unitCost, perPackage[index]),
    }));
    const created = await tx.goodsReceipt.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "BR", input.receivedAt),
        origin: input.origin,
        supplierId: input.supplierId,
        locationId,
        reason: input.reason,
        reference: input.reference,
        receivedAt: input.receivedAt,
        recordedById: actor.userId,
        lines: {
          create: entries.map(({ line, units, cost }) => ({
            tenantId: actor.tenantId,
            itemId: line.itemId,
            packagingId: line.packagingId,
            lotNumber: line.lotNumber,
            expiryDate: line.expiryDate,
            quantity: units,
            unitCost: cost,
          })),
        },
      },
      select: { id: true, number: true },
    });
    for (const { line, units, cost } of [...entries].sort((a, b) => a.line.itemId.localeCompare(b.line.itemId))) {
      await receiveStock(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        itemId: line.itemId,
        locationId,
        lotNumber: line.lotNumber,
        expiryDate: line.expiryDate,
        quantity: units,
        unitCost: cost,
        supplierId: input.supplierId,
        reason: input.reason,
        occurredAt: input.receivedAt,
        sourceType: "goods_receipt",
        sourceId: created.id,
      });
    }
    return created;
  }, TX_OPTIONS);
  await audit(actor, "logistics.receipt.create", "GoodsReceipt", receipt.id, { number: receipt.number, origin: input.origin, reason: input.reason, lines: input.lines.length });
  return receipt;
}

// ── Reading ─────────────────────────────────────────────────────────────────

const ORDER_LIST_LIMIT = 200;

export async function listOrders(tenantId: string, filter: { status?: string; supplierId?: string }) {
  const orders = await prisma.purchaseOrder.findMany({
    where: { tenantId, ...(filter.status ? { status: filter.status as never } : {}), ...(filter.supplierId ? { supplierId: filter.supplierId } : {}) },
    orderBy: { createdAt: "desc" },
    take: ORDER_LIST_LIMIT,
    include: { supplier: { select: { id: true, name: true } }, lines: { select: { quantity: true, unitPrice: true } } },
  });
  return orders.map(({ lines, ...order }) => ({
    ...order,
    lineCount: lines.length,
    total: lines.reduce((sum, l) => sum + toQuantity(l.quantity) * toQuantity(l.unitPrice), 0),
  }));
}

export async function getOrder(tenantId: string, orderId: string) {
  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, tenantId },
    include: {
      supplier: { select: { id: true, name: true } },
      lines: { orderBy: { createdAt: "asc" }, include: { item: { select: { id: true, name: true, unit: true } }, packaging: { select: { id: true, name: true } } } },
      receipts: { orderBy: { receivedAt: "desc" }, select: { id: true, number: true, receivedAt: true, reference: true } },
    },
  });
  if (!order) return null;
  return {
    ...order,
    lines: order.lines.map((line) => ({
      ...line,
      quantity: toQuantity(line.quantity),
      unitsPerPackage: toQuantity(line.unitsPerPackage),
      unitPrice: toQuantity(line.unitPrice),
      receivedUnits: toQuantity(line.receivedUnits),
      orderedUnits: orderedUnits({ quantity: toQuantity(line.quantity), unitsPerPackage: toQuantity(line.unitsPerPackage) }),
    })),
  };
}

// Receipts, newest first. `withoutOrder` is the report of the entries that bypassed the
// purchasing chain (direct purchase, donation, allocation) with their reason.
export async function listReceipts(tenantId: string, filter: { withoutOrder?: boolean }) {
  const receipts = await prisma.goodsReceipt.findMany({
    where: { tenantId, ...(filter.withoutOrder ? { origin: { not: "purchase_order" } } : {}) },
    orderBy: { receivedAt: "desc" },
    take: ORDER_LIST_LIMIT,
    include: {
      supplier: { select: { id: true, name: true } },
      location: { select: { id: true, name: true } },
      order: { select: { id: true, number: true } },
      lines: { select: { quantity: true } },
    },
  });
  return receipts.map(({ lines, ...receipt }) => ({ ...receipt, lineCount: lines.length }));
}

export async function getReceipt(tenantId: string, receiptId: string) {
  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, tenantId },
    include: {
      supplier: { select: { id: true, name: true } },
      location: { select: { id: true, name: true } },
      order: { select: { id: true, number: true } },
      lines: { include: { item: { select: { id: true, name: true } }, packaging: { select: { id: true, name: true } } } },
    },
  });
  if (!receipt) return null;
  return { ...receipt, lines: receipt.lines.map((line) => ({ ...line, quantity: toQuantity(line.quantity), unitCost: line.unitCost === null ? null : toQuantity(line.unitCost) })) };
}
