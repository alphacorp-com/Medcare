// Supplier invoices and payments. An invoice is recorded, matched against the purchase order and
// what was received, then validated (right `validate`): it becomes a debt that payments bring down.
// Matching never changes stock or the weighted-average cost, which come from the receipts.
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { ageBucket, invoiceSubtotal, invoiceTotal, lineDiscrepancies, outstanding, statusAfterPayment, type AgeBucket, type Discrepancy, type OrderLineMatch } from "@/lib/logistics/finance-math";
import type { InvoiceInput, PaymentInput } from "@/lib/logistics/finance-input";
import { activeSupplier, unitsPerPackage } from "@/lib/logistics/purchasing";
import { round2 } from "@/lib/logistics/purchasing-math";
import { audit, LIST_LIMIT, lockStatus, ServicesError, TX_OPTIONS, type Actor, type Tx } from "@/lib/logistics/services-core";
import { stockValue } from "@/lib/stock/average-cost";
import { roundQuantity, toQuantity } from "@/lib/stock/quantity";

const INVOICEABLE = ["approved", "partially_received", "received", "closed"];

// ── Matching ────────────────────────────────────────────────────────────────

interface MatchRow extends OrderLineMatch {
  itemId: string;
  packagingId: string | null;
}

// What each line of the order allows to bill: what was received, and what the other validated
// invoices already bill (a recorded one is not a debt yet and does not count, so the first to be
// validated is not blamed for the others). `exceptInvoiceId` leaves out the invoice being matched.
async function orderMatches(tx: Tx, tenantId: string, orderId: string, exceptInvoiceId?: string) {
  const orderLines = await tx.purchaseOrderLine.findMany({ where: { orderId, tenantId } });
  const billed = await tx.supplierInvoiceLine.findMany({
    where: { tenantId, orderLineId: { in: orderLines.map((l) => l.id) }, invoice: { status: { in: ["validated", "partially_paid", "paid"] }, ...(exceptInvoiceId ? { id: { not: exceptInvoiceId } } : {}) } },
    select: { orderLineId: true, quantity: true },
  });
  const billedBy = new Map<string, number>();
  for (const b of billed) billedBy.set(b.orderLineId!, roundQuantity((billedBy.get(b.orderLineId!) ?? 0) + toQuantity(b.quantity)));
  return new Map<string, MatchRow>(
    orderLines.map((l) => [
      l.id,
      {
        itemId: l.itemId,
        packagingId: l.packagingId,
        unitPrice: toQuantity(l.unitPrice),
        receivedQuantity: roundQuantity(toQuantity(l.receivedUnits) / toQuantity(l.unitsPerPackage)),
        invoicedQuantity: billedBy.get(l.id) ?? 0,
      },
    ])
  );
}

// The discrepancies of each line, billing the lines of one invoice one after the other (two lines
// of the same order line together cannot bill more than what is left).
function matchLines(lines: { orderLineId: string | null; quantity: number; unitPrice: number }[], matches: Map<string, MatchRow>): Discrepancy[][] {
  const added = new Map<string, number>();
  return lines.map((line) => {
    const match = line.orderLineId ? matches.get(line.orderLineId) : undefined;
    if (!match) return lineDiscrepancies(line, null);
    const before = added.get(line.orderLineId!) ?? 0;
    added.set(line.orderLineId!, before + line.quantity);
    return lineDiscrepancies(line, { ...match, invoicedQuantity: roundQuantity(match.invoicedQuantity + before) });
  });
}

const stored = (d: Discrepancy[]) => (d.length === 0 ? null : d.join(","));

// ── Invoices ────────────────────────────────────────────────────────────────

export async function createInvoice(actor: Actor, input: InvoiceInput) {
  try {
    const invoice = await prisma.$transaction(async (tx) => {
      await activeSupplier(tx, actor.tenantId, input.supplierId);
      let matches = new Map<string, MatchRow>();
      if (input.orderId) {
        await lockStatus(tx, "purchase_orders", actor.tenantId, input.orderId);
        const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: input.orderId }, select: { supplierId: true, status: true } });
        if (order.supplierId !== input.supplierId) throw new ServicesError("order_supplier_mismatch");
        if (!INVOICEABLE.includes(order.status)) throw new ServicesError("order_not_invoiceable");
        matches = await orderMatches(tx, actor.tenantId, input.orderId);
      }
      // Resolve the article and packaging of each line: the order line's, or the one named.
      const resolved = input.lines.map((line, index) => {
        if (!line.orderLineId) return { ...line, itemId: line.itemId!, packagingId: line.packagingId };
        const match = matches.get(line.orderLineId);
        if (!match) throw new ServicesError("order_line_not_found", index);
        return { ...line, itemId: match.itemId, packagingId: match.packagingId };
      });
      await unitsPerPackage(tx, actor.tenantId, resolved); // article and packaging belong to the facility
      const subtotal = invoiceSubtotal(resolved);
      if (invoiceTotal(subtotal, input.taxAmount) !== input.total) throw new ServicesError("total_mismatch");
      const discrepancies = matchLines(resolved, matches);
      return tx.supplierInvoice.create({
        data: {
          tenantId: actor.tenantId,
          number: await nextDocumentNumber(tx, actor.tenantId, "FF", input.invoiceDate),
          supplierId: input.supplierId,
          orderId: input.orderId,
          supplierRef: input.supplierRef,
          invoiceDate: input.invoiceDate,
          dueDate: input.dueDate,
          subtotal,
          taxAmount: input.taxAmount,
          total: input.total,
          notes: input.notes,
          createdById: actor.userId,
          lines: { create: resolved.map((l, i) => ({ tenantId: actor.tenantId, orderLineId: l.orderLineId, itemId: l.itemId, packagingId: l.packagingId, quantity: l.quantity, unitPrice: l.unitPrice, discrepancies: stored(discrepancies[i]) })) },
        },
        select: { id: true, number: true },
      });
    }, TX_OPTIONS);
    await audit(actor, "logistics.invoice.create", "SupplierInvoice", invoice.id, { number: invoice.number, supplierId: input.supplierId, orderId: input.orderId, total: input.total });
    return invoice;
  } catch (error) {
    // The partial unique index: this supplier invoice number is already entered.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ServicesError("duplicate_invoice");
    throw error;
  }
}

// Validation matches again under the order's lock (receipts and other invoices may have changed
// since the invoice was entered). With discrepancies a reason is required and kept.
export async function validateInvoice(actor: Actor, invoiceId: string, reason: string | null) {
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.supplierInvoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId }, include: { lines: true } });
    if (!invoice) throw new ServicesError("invoice_not_found");
    if (invoice.orderId) await lockStatus(tx, "purchase_orders", actor.tenantId, invoice.orderId);
    if ((await lockStatus(tx, "supplier_invoices", actor.tenantId, invoiceId)) !== "recorded") throw new ServicesError("invalid_status");
    const matches = invoice.orderId ? await orderMatches(tx, actor.tenantId, invoice.orderId, invoiceId) : new Map<string, MatchRow>();
    const lines = invoice.lines.map((l) => ({ id: l.id, orderLineId: l.orderLineId, quantity: toQuantity(l.quantity), unitPrice: toQuantity(l.unitPrice) }));
    const discrepancies = matchLines(lines, matches);
    const flagged = discrepancies.some((d) => d.length > 0);
    if (flagged && !reason) throw new ServicesError("discrepancy_reason_required");
    for (const [i, line] of lines.entries()) await tx.supplierInvoiceLine.update({ where: { id: line.id }, data: { discrepancies: stored(discrepancies[i]) } });
    await tx.supplierInvoice.update({ where: { id: invoiceId }, data: { status: "validated", validatedById: actor.userId, validatedAt: new Date(), matchReason: flagged ? reason : null } });
    return { flagged, createdById: invoice.createdById };
  }, TX_OPTIONS);
  await audit(actor, "logistics.invoice.validate", "SupplierInvoice", invoiceId, { discrepancies: result.flagged, reason: result.flagged ? reason : null, createdById: result.createdById, selfValidated: result.createdById === actor.userId });
}

// Cancelled while nothing was paid on it: its debt disappears and its supplier number can be entered again.
export async function cancelInvoice(actor: Actor, invoiceId: string, reason: string) {
  const existing = await prisma.supplierInvoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId }, select: { exportId: true } });
  if (!existing) throw new ServicesError("invoice_not_found");
  // Already handed to the accountant: cancelling it here would leave their books unchanged.
  if (existing.exportId) throw new ServicesError("already_exported");
  const changed = await prisma.supplierInvoice.updateMany({
    where: { id: invoiceId, tenantId: actor.tenantId, status: { in: ["recorded", "validated"] }, paidAmount: 0, exportId: null },
    data: { status: "cancelled", cancelReason: reason },
  });
  if (changed.count === 0) {
    // An export may have taken it between the two statements.
    const now = await prisma.supplierInvoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId }, select: { exportId: true } });
    throw new ServicesError(now?.exportId ? "already_exported" : "invalid_status");
  }
  await audit(actor, "logistics.invoice.cancel", "SupplierInvoice", invoiceId, { reason });
}

// ── Payments ────────────────────────────────────────────────────────────────

// The outstanding amount is read under the invoice's lock: two simultaneous payments cannot together exceed it.
export async function recordPayment(actor: Actor, invoiceId: string, input: PaymentInput) {
  const payment = await prisma.$transaction(async (tx) => {
    const status = await lockStatus(tx, "supplier_invoices", actor.tenantId, invoiceId);
    if (status !== "validated" && status !== "partially_paid") throw new ServicesError("invalid_status");
    const invoice = await tx.supplierInvoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { total: true, paidAmount: true } });
    const paid = round2(toQuantity(invoice.paidAmount) + input.amount);
    if (paid > toQuantity(invoice.total)) throw new ServicesError("over_payment");
    const created = await tx.supplierPayment.create({
      data: { tenantId: actor.tenantId, number: await nextDocumentNumber(tx, actor.tenantId, "PA", input.paidAt), invoiceId, amount: input.amount, paidAt: input.paidAt, method: input.method, reference: input.reference, recordedById: actor.userId },
      select: { id: true, number: true },
    });
    await tx.supplierInvoice.update({ where: { id: invoiceId }, data: { paidAmount: paid, status: statusAfterPayment(toQuantity(invoice.total), paid) } });
    return created;
  }, TX_OPTIONS);
  await audit(actor, "logistics.payment.record", "SupplierPayment", payment.id, { number: payment.number, invoiceId, amount: input.amount, method: input.method });
  return payment;
}

// ── Reading ─────────────────────────────────────────────────────────────────

export async function listInvoices(tenantId: string, filter: { status?: string; supplierId?: string }) {
  const invoices = await prisma.supplierInvoice.findMany({
    where: { tenantId, ...(filter.status ? { status: filter.status as never } : {}), ...(filter.supplierId ? { supplierId: filter.supplierId } : {}) },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: { supplier: { select: { id: true, name: true } }, order: { select: { id: true, number: true } }, lines: { select: { discrepancies: true } } },
  });
  return invoices.map(({ lines, ...invoice }) => ({
    ...invoice,
    subtotal: toQuantity(invoice.subtotal),
    taxAmount: toQuantity(invoice.taxAmount),
    total: toQuantity(invoice.total),
    paidAmount: toQuantity(invoice.paidAmount),
    outstanding: outstanding(toQuantity(invoice.total), toQuantity(invoice.paidAmount)),
    hasDiscrepancy: lines.some((l) => l.discrepancies),
  }));
}

// A recorded invoice shows its discrepancies as they stand now, so the validator sees the current picture.
export async function getInvoice(tenantId: string, invoiceId: string) {
  const invoice = await prisma.supplierInvoice.findFirst({
    where: { id: invoiceId, tenantId },
    include: {
      supplier: { select: { id: true, name: true } },
      order: { select: { id: true, number: true } },
      lines: { orderBy: { id: "asc" }, include: { item: { select: { id: true, name: true } }, packaging: { select: { id: true, name: true } } } },
      payments: { orderBy: { paidAt: "asc" } },
    },
  });
  if (!invoice) return null;
  const lines = invoice.lines.map((l) => ({ id: l.id, orderLineId: l.orderLineId, quantity: toQuantity(l.quantity), unitPrice: toQuantity(l.unitPrice) }));
  let live: Discrepancy[][] | null = null;
  if (invoice.status === "recorded") live = matchLines(lines, invoice.orderId ? await orderMatches(prisma, tenantId, invoice.orderId, invoiceId) : new Map());
  return {
    ...invoice,
    subtotal: toQuantity(invoice.subtotal),
    taxAmount: toQuantity(invoice.taxAmount),
    total: toQuantity(invoice.total),
    paidAmount: toQuantity(invoice.paidAmount),
    outstanding: outstanding(toQuantity(invoice.total), toQuantity(invoice.paidAmount)),
    lines: invoice.lines.map((l, i) => ({
      ...l,
      quantity: lines[i].quantity,
      unitPrice: lines[i].unitPrice,
      discrepancies: live ? live[i] : l.discrepancies ? (l.discrepancies.split(",") as Discrepancy[]) : [],
    })),
    payments: invoice.payments.map((p) => ({ ...p, amount: toQuantity(p.amount) })),
  };
}

// For the invoice form: what each line of an order allows to bill now.
export async function invoiceableLines(tenantId: string, orderId: string) {
  const order = await prisma.purchaseOrder.findFirst({ where: { id: orderId, tenantId }, select: { id: true, status: true, supplierId: true } });
  if (!order) throw new ServicesError("order_not_found");
  const matches = await orderMatches(prisma, tenantId, orderId);
  const lines = await prisma.purchaseOrderLine.findMany({ where: { orderId, tenantId }, orderBy: { id: "asc" }, include: { item: { select: { name: true } }, packaging: { select: { name: true } } } });
  return lines.map((l) => {
    const m = matches.get(l.id)!;
    return { orderLineId: l.id, item: l.item.name, packaging: l.packaging?.name ?? null, unitPrice: m.unitPrice, receivedQuantity: m.receivedQuantity, invoicedQuantity: m.invoicedQuantity, billable: Math.max(0, roundQuantity(m.receivedQuantity - m.invoicedQuantity)) };
  });
}

export interface PayableInvoice {
  id: string;
  number: string;
  supplierRef: string;
  dueDate: Date | null;
  total: number;
  outstanding: number;
  bucket: AgeBucket;
}

// Debts: validated invoices not fully paid, by supplier, with how late they are.
export async function payables(tenantId: string, today = new Date()) {
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const invoices = await prisma.supplierInvoice.findMany({
    where: { tenantId, status: { in: ["validated", "partially_paid"] } },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    include: { supplier: { select: { id: true, name: true } } },
  });
  const empty = (): Record<AgeBucket, number> => ({ not_due: 0, d0_30: 0, d31_60: 0, d61_plus: 0 });
  const suppliers = new Map<string, { supplierId: string; name: string; outstanding: number; buckets: Record<AgeBucket, number>; invoices: PayableInvoice[] }>();
  const totals = empty();
  for (const invoice of invoices) {
    const left = outstanding(toQuantity(invoice.total), toQuantity(invoice.paidAmount));
    const bucket = ageBucket(invoice.dueDate, day);
    const entry = suppliers.get(invoice.supplierId) ?? { supplierId: invoice.supplierId, name: invoice.supplier.name, outstanding: 0, buckets: empty(), invoices: [] };
    entry.outstanding = round2(entry.outstanding + left);
    entry.buckets[bucket] = round2(entry.buckets[bucket] + left);
    entry.invoices.push({ id: invoice.id, number: invoice.number, supplierRef: invoice.supplierRef, dueDate: invoice.dueDate, total: toQuantity(invoice.total), outstanding: left, bucket });
    suppliers.set(invoice.supplierId, entry);
    totals[bucket] = round2(totals[bucket] + left);
  }
  const list = [...suppliers.values()].sort((a, b) => b.outstanding - a.outstanding);
  return { suppliers: list, buckets: totals, outstanding: round2(list.reduce((sum, s) => sum + s.outstanding, 0)) };
}

// ── Valuation ───────────────────────────────────────────────────────────────

// Stock valued at the weighted-average cost, per article and in total. An article that never had a
// costed receipt has no value: it is counted apart, not valued at zero.
export async function valuation(tenantId: string) {
  const items = await prisma.medicationInventory.findMany({ where: { tenantId, isActive: true, stock: { gt: 0 } }, select: { id: true, name: true, unit: true, stock: true, averageCost: true }, orderBy: { name: "asc" } });
  const rows = items.map((i) => {
    const stock = toQuantity(i.stock);
    const averageCost = i.averageCost === null ? null : Number(i.averageCost);
    return { id: i.id, name: i.name, unit: i.unit, stock, averageCost, value: stockValue(stock, averageCost) };
  });
  return { items: rows, totalValue: round2(rows.reduce((sum, r) => sum + (r.value ?? 0), 0)), uncosted: rows.filter((r) => r.value === null).length };
}
