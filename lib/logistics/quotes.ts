// Price requests (what we ask several suppliers) and supplier quotes (what they answer). Both are
// optional steps before an order; accepting a quote creates a draft order with its prices.
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { recordAuditEvent } from "@/lib/audit";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { PurchasingError, activeSupplier, createOrderInTx, unitsPerPackage, type Actor } from "@/lib/logistics/purchasing";
import type { PriceRequestInput, QuoteInput } from "@/lib/logistics/quotes-input";
import { recordSupplierPrices } from "@/lib/logistics/supplier-prices";
import { toQuantity } from "@/lib/stock/quantity";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };
const LIST_LIMIT = 200;

const audit = (actor: Actor, action: string, resourceType: string, resourceId: string, payload: Record<string, unknown>) =>
  recordAuditEvent({ tenantId: actor.tenantId, actorId: actor.userId, actorType: "tenant_user", action, resourceType, resourceId, payload });

// ── Price requests ──────────────────────────────────────────────────────────

export async function createPriceRequest(actor: Actor, input: PriceRequestInput) {
  const request = await prisma.$transaction(async (tx) => {
    const suppliers = await tx.supplier.findMany({ where: { tenantId: actor.tenantId, id: { in: input.supplierIds }, isActive: true }, select: { id: true } });
    if (suppliers.length !== input.supplierIds.length) throw new PurchasingError("supplier_not_found");
    await unitsPerPackage(tx, actor.tenantId, input.lines);
    return tx.priceRequest.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "DP"),
        notes: input.notes,
        createdById: actor.userId,
        lines: { create: input.lines.map((l) => ({ tenantId: actor.tenantId, ...l })) },
        suppliers: { create: input.supplierIds.map((supplierId) => ({ tenantId: actor.tenantId, supplierId })) },
      },
      select: { id: true, number: true },
    });
  }, TX_OPTIONS);
  await audit(actor, "logistics.price_request.create", "PriceRequest", request.id, { number: request.number, suppliers: input.supplierIds.length, lines: input.lines.length });
  return request;
}

export async function closePriceRequest(actor: Actor, requestId: string) {
  const exists = await prisma.priceRequest.count({ where: { id: requestId, tenantId: actor.tenantId } });
  if (!exists) throw new PurchasingError("request_not_found");
  const changed = await prisma.priceRequest.updateMany({ where: { id: requestId, tenantId: actor.tenantId, status: "open" }, data: { status: "closed", closedAt: new Date() } });
  if (changed.count === 0) throw new PurchasingError("invalid_status");
  await audit(actor, "logistics.price_request.close", "PriceRequest", requestId, {});
}

export async function listPriceRequests(tenantId: string) {
  const requests = await prisma.priceRequest.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: { _count: { select: { lines: true, suppliers: true, quotes: true } } },
  });
  return requests.map(({ _count, ...request }) => ({ ...request, lineCount: _count.lines, supplierCount: _count.suppliers, quoteCount: _count.quotes }));
}

// The request with what was asked, whom, and the quotes received: the comparison reads from it.
export async function getPriceRequest(tenantId: string, requestId: string) {
  const request = await prisma.priceRequest.findFirst({
    where: { id: requestId, tenantId },
    include: {
      lines: { include: { item: { select: { id: true, name: true } }, packaging: { select: { id: true, name: true } } } },
      suppliers: { include: { supplier: { select: { id: true, name: true } } } },
      quotes: { orderBy: { createdAt: "asc" }, include: { supplier: { select: { id: true, name: true } }, lines: true } },
    },
  });
  if (!request) return null;
  return {
    ...request,
    lines: request.lines.map((l) => ({ ...l, quantity: toQuantity(l.quantity) })),
    quotes: request.quotes.map((q) => ({ ...q, lines: q.lines.map((l) => ({ ...l, quantity: toQuantity(l.quantity), unitPrice: toQuantity(l.unitPrice) })) })),
  };
}

// ── Quotes ──────────────────────────────────────────────────────────────────

export async function createQuote(actor: Actor, input: QuoteInput) {
  const quote = await prisma.$transaction(async (tx) => {
    await activeSupplier(tx, actor.tenantId, input.supplierId);
    if (input.requestId && !(await tx.priceRequest.count({ where: { id: input.requestId, tenantId: actor.tenantId } }))) throw new PurchasingError("request_not_found");
    await unitsPerPackage(tx, actor.tenantId, input.lines);
    return tx.supplierQuote.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "DV"),
        supplierId: input.supplierId,
        requestId: input.requestId,
        reference: input.reference,
        validUntil: input.validUntil,
        notes: input.notes,
        createdById: actor.userId,
        lines: { create: input.lines.map((l) => ({ tenantId: actor.tenantId, itemId: l.itemId, packagingId: l.packagingId, quantity: l.quantity, unitPrice: l.unitPrice })) },
      },
      select: { id: true, number: true },
    });
  }, TX_OPTIONS);
  await audit(actor, "logistics.quote.create", "SupplierQuote", quote.id, { number: quote.number, supplierId: input.supplierId, requestId: input.requestId, lines: input.lines.length });
  return quote;
}

export async function listQuotes(tenantId: string, filter: { status?: string }) {
  const quotes = await prisma.supplierQuote.findMany({
    where: { tenantId, ...(filter.status ? { status: filter.status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: { supplier: { select: { id: true, name: true } }, request: { select: { id: true, number: true } }, lines: { select: { quantity: true, unitPrice: true } } },
  });
  return quotes.map(({ lines, ...quote }) => ({ ...quote, lineCount: lines.length, total: lines.reduce((sum, l) => sum + toQuantity(l.quantity) * toQuantity(l.unitPrice), 0) }));
}

export async function getQuote(tenantId: string, quoteId: string) {
  const quote = await prisma.supplierQuote.findFirst({
    where: { id: quoteId, tenantId },
    include: {
      supplier: { select: { id: true, name: true } },
      request: { select: { id: true, number: true } },
      orders: { select: { id: true, number: true } },
      lines: { include: { item: { select: { id: true, name: true } }, packaging: { select: { id: true, name: true } } } },
    },
  });
  if (!quote) return null;
  return { ...quote, lines: quote.lines.map((l) => ({ ...l, quantity: toQuantity(l.quantity), unitPrice: toQuantity(l.unitPrice) })) };
}

// Accepting turns the quote into a draft order at its prices (to be approved like any order)
// and records them as the supplier's latest prices. A quote past its validity date is refused:
// the supplier is no longer bound to it.
export async function acceptQuote(actor: Actor, quoteId: string, now = new Date()) {
  const order = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`
      SELECT status::text AS status FROM "tenant_template"."supplier_quotes"
      WHERE id = ${quoteId}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE
    `);
    if (rows.length === 0) throw new PurchasingError("quote_not_found");
    if (rows[0].status !== "received") throw new PurchasingError("invalid_status");
    const quote = await tx.supplierQuote.findUniqueOrThrow({ where: { id: quoteId }, include: { lines: true } });
    if (quote.validUntil && quote.validUntil.getTime() < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) throw new PurchasingError("quote_expired");
    const lines = quote.lines.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId, quantity: toQuantity(l.quantity), unitPrice: toQuantity(l.unitPrice) }));
    const created = await createOrderInTx(tx, actor, { supplierId: quote.supplierId, expectedAt: null, notes: quote.reference ? `${quote.number} / ${quote.reference}` : quote.number, lines }, quote.id);
    await tx.supplierQuote.update({ where: { id: quote.id }, data: { status: "accepted" } });
    await recordSupplierPrices(tx, actor.tenantId, quote.supplierId, lines, "quote");
    return created;
  }, TX_OPTIONS);
  await audit(actor, "logistics.quote.accept", "SupplierQuote", quoteId, { orderId: order.id, orderNumber: order.number });
  return order;
}

export async function rejectQuote(actor: Actor, quoteId: string) {
  const exists = await prisma.supplierQuote.count({ where: { id: quoteId, tenantId: actor.tenantId } });
  if (!exists) throw new PurchasingError("quote_not_found");
  const changed = await prisma.supplierQuote.updateMany({ where: { id: quoteId, tenantId: actor.tenantId, status: "received" }, data: { status: "rejected" } });
  if (changed.count === 0) throw new PurchasingError("invalid_status");
  await audit(actor, "logistics.quote.reject", "SupplierQuote", quoteId, {});
}
