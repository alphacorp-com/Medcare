// Validation of the finance forms: supplier invoices and payments. Pure, unit-tested in
// finance-input.test.ts; every route validates server-side with these.
import { calendarDate, quantity, text, uuid } from "@/lib/stock/input";
import { fail, lines, type Result } from "@/lib/logistics/purchasing-input";
import { round2 } from "@/lib/logistics/purchasing-math";

const MAX_AMOUNT = 1e11;
const MAX_REF = 60;
const MAX_NOTES = 2000;

export const PAYMENT_METHODS = ["cash", "bank_transfer", "cheque", "mobile_money"] as const;
export type PaymentMethodInput = (typeof PAYMENT_METHODS)[number];

// A money amount to the cent, from a number or a numeric string; undefined when not one.
function amount(value: unknown, { allowZero }: { allowZero: boolean }): number | undefined {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n > MAX_AMOUNT || n < 0 || (n === 0 && !allowZero)) return undefined;
  return round2(n);
}

const startOfToday = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export interface InvoiceInput {
  supplierId: string;
  orderId: string | null;
  supplierRef: string;
  invoiceDate: Date;
  dueDate: Date | null;
  taxAmount: number;
  // The total printed on the invoice, checked against the lines plus the tax.
  total: number;
  notes: string | null;
  lines: { orderLineId: string | null; itemId: string | null; packagingId: string | null; quantity: number; unitPrice: number }[];
}

// A line that comes from an order line carries only that line's id (the article and the packaging
// are the order line's); a line without one names its article.
export function parseInvoice(body: Record<string, unknown>, now = new Date()): Result<InvoiceInput> {
  const supplierId = uuid(body.supplierId);
  if (!supplierId) return fail("invalid_supplier");
  const orderId = body.orderId === undefined || body.orderId === null || body.orderId === "" ? null : uuid(body.orderId);
  if (body.orderId && !orderId) return fail("invalid_order");
  const supplierRef = text(body.supplierRef, MAX_REF);
  if (supplierRef === undefined) return fail("invalid_reference");
  if (!supplierRef) return fail("reference_required");
  const invoiceDate = calendarDate(body.invoiceDate);
  if (invoiceDate === undefined || invoiceDate === null) return fail("invalid_date");
  if (invoiceDate > startOfToday(now)) return fail("future_date");
  const dueDate = calendarDate(body.dueDate);
  if (dueDate === undefined || (dueDate !== null && dueDate < invoiceDate)) return fail("invalid_due_date");
  const taxAmount = body.taxAmount === undefined || body.taxAmount === null || body.taxAmount === "" ? 0 : amount(body.taxAmount, { allowZero: true });
  if (taxAmount === undefined) return fail("invalid_tax");
  const total = amount(body.total, { allowZero: false });
  if (total === undefined) return fail("invalid_total");
  const notes = text(body.notes, MAX_NOTES);
  if (notes === undefined) return fail("invalid_notes");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);

  const out: InvoiceInput["lines"] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const orderLineId = entry.orderLineId === undefined || entry.orderLineId === null || entry.orderLineId === "" ? null : uuid(entry.orderLineId);
    if (entry.orderLineId && !orderLineId) return fail("invalid_order_line", index);
    if (orderLineId && !orderId) return fail("invalid_order_line", index);
    const itemId = orderLineId ? null : uuid(entry.itemId);
    if (!orderLineId && !itemId) return fail("invalid_article", index);
    const packagingId = orderLineId || entry.packagingId === undefined || entry.packagingId === null || entry.packagingId === "" ? null : uuid(entry.packagingId);
    if (!orderLineId && entry.packagingId && !packagingId) return fail("invalid_packaging", index);
    const key = orderLineId ?? `${itemId}:${packagingId ?? ""}`;
    if (seen.has(key)) return fail("duplicate_line", index);
    seen.add(key);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    const unitPrice = amount(entry.unitPrice, { allowZero: true });
    if (unitPrice === undefined) return fail("invalid_unit_price", index);
    out.push({ orderLineId, itemId, packagingId, quantity: qty, unitPrice });
  }
  return { ok: true, value: { supplierId, orderId, supplierRef, invoiceDate, dueDate, taxAmount, total, notes, lines: out } };
}

export interface PaymentInput {
  amount: number;
  paidAt: Date;
  method: PaymentMethodInput;
  reference: string | null;
}

export function parsePayment(body: Record<string, unknown>, now = new Date()): Result<PaymentInput> {
  const value = amount(body.amount, { allowZero: false });
  if (value === undefined) return fail("invalid_amount");
  const paidAt = body.paidAt === undefined || body.paidAt === null || body.paidAt === "" ? startOfToday(now) : calendarDate(body.paidAt);
  if (paidAt === undefined || paidAt === null) return fail("invalid_date");
  if (paidAt > startOfToday(now)) return fail("future_date");
  if (!(PAYMENT_METHODS as readonly unknown[]).includes(body.method)) return fail("invalid_method");
  const reference = text(body.reference, 80);
  if (reference === undefined) return fail("invalid_reference");
  return { ok: true, value: { amount: value, paidAt, method: body.method as PaymentMethodInput, reference } };
}

// Reason that lets a validation go ahead despite discrepancies; empty is allowed when there is none.
export function parseValidation(body: Record<string, unknown>): Result<{ reason: string | null }> {
  const reason = text(body.reason, 500);
  if (reason === undefined) return fail("invalid_reason");
  return { ok: true, value: { reason } };
}
