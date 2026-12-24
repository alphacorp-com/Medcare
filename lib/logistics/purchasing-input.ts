// Validation of the purchasing forms (orders and receipts). Pure, unit-tested in
// purchasing-input.test.ts. Every route validates server-side with these.
import { calendarDate, occurredAt, quantity, text, uuid } from "@/lib/stock/input";
import { round2 } from "@/lib/logistics/purchasing-math";

export const MAX_ORDER_LINES = 100;
const MAX_NOTES = 2000;
const MAX_REASON = 255;
const MAX_REFERENCE = 80;
const MAX_LOT_NUMBER = 60;
const MAX_PRICE = 1e10;

export const RECEIPT_ORIGINS_WITHOUT_ORDER = ["direct_purchase", "donation", "allocation"] as const;
export type DirectReceiptOrigin = (typeof RECEIPT_ORIGINS_WITHOUT_ORDER)[number];

export type PurchasingInputError =
  | "invalid_supplier"
  | "invalid_barcode"
  | "invalid_expected_date"
  | "invalid_notes"
  | "invalid_lines"
  | "too_many_lines"
  | "invalid_article"
  | "invalid_packaging"
  | "invalid_quantity"
  | "invalid_unit_price"
  | "invalid_lot_number"
  | "invalid_expiry_date"
  | "invalid_date"
  | "future_date"
  | "invalid_location"
  | "invalid_reason"
  | "reason_required"
  | "invalid_reference"
  | "invalid_origin"
  | "invalid_suppliers"
  | "invalid_request"
  | "invalid_order_line"
  | "duplicate_order_line"
  | "invalid_line"
  | "duplicate_line"
  | "invalid_order"
  | "reference_required"
  | "invalid_due_date"
  | "invalid_tax"
  | "invalid_total"
  | "invalid_amount"
  | "invalid_method"
  | "invalid_account"
  | "invalid_journal"
  | "invalid_csv_option"
  | "invalid_format"
  | "invalid_code"
  | "invalid_type"
  | "invalid_label"
  | "invalid_status"
  | "invalid_text"
  | "invalid_cost"
  | "invalid_exam"
  | "invalid_key_name"
  | "invalid_expiry"
  | "duplicate_code";

export type Result<T> = { ok: true; value: T } | { ok: false; error: PurchasingInputError; line?: number };
export const fail = (error: PurchasingInputError, line?: number) => ({ ok: false as const, error, ...(line === undefined ? {} : { line }) });

function price(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > MAX_PRICE) return undefined;
  return round2(n);
}

export function lines(raw: unknown): Record<string, unknown>[] | PurchasingInputError {
  if (!Array.isArray(raw) || raw.length === 0 || raw.some((entry) => !entry || typeof entry !== "object")) return "invalid_lines";
  if (raw.length > MAX_ORDER_LINES) return "too_many_lines";
  return raw as Record<string, unknown>[];
}

// ── Purchase order ──────────────────────────────────────────────────────────

export interface OrderLineInput {
  itemId: string;
  packagingId: string | null;
  quantity: number;
  unitPrice: number;
}

export interface OrderInput {
  supplierId: string;
  expectedAt: Date | null;
  notes: string | null;
  lines: OrderLineInput[];
}

// The same article may appear on two lines (two packagings), but not twice with the same one.
export function parseOrder(body: Record<string, unknown>): Result<OrderInput> {
  const supplierId = uuid(body.supplierId);
  if (!supplierId) return fail("invalid_supplier");
  const expectedAt = calendarDate(body.expectedAt);
  if (expectedAt === undefined) return fail("invalid_expected_date");
  const notes = text(body.notes, MAX_NOTES);
  if (notes === undefined) return fail("invalid_notes");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);

  const out: OrderLineInput[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const itemId = uuid(entry.itemId);
    if (!itemId) return fail("invalid_article", index);
    const packagingId = entry.packagingId === undefined || entry.packagingId === null || entry.packagingId === "" ? null : uuid(entry.packagingId);
    if (entry.packagingId && !packagingId) return fail("invalid_packaging", index);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    const unitPrice = price(entry.unitPrice);
    if (unitPrice === undefined || unitPrice === null) return fail("invalid_unit_price", index);
    const key = `${itemId}:${packagingId ?? ""}`;
    if (seen.has(key)) return fail("invalid_lines", index);
    seen.add(key);
    out.push({ itemId, packagingId, quantity: qty, unitPrice });
  }
  return { ok: true, value: { supplierId, expectedAt, notes, lines: out } };
}

// ── Receipts ────────────────────────────────────────────────────────────────

interface ReceiptHeader {
  locationId: string | null;
  reference: string | null;
  receivedAt: Date;
}

function receiptHeader(body: Record<string, unknown>, now: Date): Result<ReceiptHeader> {
  const reference = text(body.reference, MAX_REFERENCE);
  if (reference === undefined) return fail("invalid_reference");
  const at = occurredAt(body.receivedAt, now);
  if (typeof at === "string") return fail(at === "future_date" ? "future_date" : "invalid_date");
  const locationId = body.locationId === undefined || body.locationId === null || body.locationId === "" ? null : uuid(body.locationId);
  if (body.locationId && !locationId) return fail("invalid_location");
  return { ok: true, value: { locationId, reference, receivedAt: at } };
}

function lotFields(entry: Record<string, unknown>, index: number): Result<{ lotNumber: string; expiryDate: Date | null }> {
  const lotNumber = text(entry.lotNumber, MAX_LOT_NUMBER);
  if (!lotNumber) return fail("invalid_lot_number", index);
  const expiryDate = calendarDate(entry.expiryDate);
  if (expiryDate === undefined) return fail("invalid_expiry_date", index);
  return { ok: true, value: { lotNumber: lotNumber.toUpperCase(), expiryDate } };
}

export interface OrderReceiptInput extends ReceiptHeader {
  // Quantities are in the order line's own unit (packages, or stock units without packaging).
  lines: { orderLineId: string; lotNumber: string; expiryDate: Date | null; quantity: number }[];
}

// Delivery against an order: only lines of that order, each at most once per delivery.
export function parseOrderReceipt(body: Record<string, unknown>, now = new Date()): Result<OrderReceiptInput> {
  const header = receiptHeader(body, now);
  if (!header.ok) return header;
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);
  const out: OrderReceiptInput["lines"] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const orderLineId = uuid(entry.orderLineId);
    if (!orderLineId) return fail("invalid_order_line", index);
    // A line delivered in two lots is sent as two entries with different lot numbers.
    const lot = lotFields(entry, index);
    if (!lot.ok) return lot;
    const key = `${orderLineId}:${lot.value.lotNumber}`;
    if (seen.has(key)) return fail("duplicate_order_line", index);
    seen.add(key);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    out.push({ orderLineId, ...lot.value, quantity: qty });
  }
  return { ok: true, value: { ...header.value, lines: out } };
}

export interface DirectReceiptInput extends ReceiptHeader {
  origin: DirectReceiptOrigin;
  supplierId: string | null;
  reason: string;
  lines: { itemId: string; packagingId: string | null; lotNumber: string; expiryDate: Date | null; quantity: number; unitCost: number | null }[];
}

// Entry without an order (urgent purchase, donation, allocation): the reason is required, and
// the report of the entries without an order lists it.
export function parseDirectReceipt(body: Record<string, unknown>, now = new Date()): Result<DirectReceiptInput> {
  if (!(RECEIPT_ORIGINS_WITHOUT_ORDER as readonly unknown[]).includes(body.origin)) return fail("invalid_origin");
  const header = receiptHeader(body, now);
  if (!header.ok) return header;
  const reason = text(body.reason, MAX_REASON);
  if (reason === undefined) return fail("invalid_reason");
  if (!reason) return fail("reason_required");
  const supplierId = body.supplierId === undefined || body.supplierId === null || body.supplierId === "" ? null : uuid(body.supplierId);
  if (body.supplierId && !supplierId) return fail("invalid_supplier");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);

  const out: DirectReceiptInput["lines"] = [];
  for (const [index, entry] of raw.entries()) {
    const itemId = uuid(entry.itemId);
    if (!itemId) return fail("invalid_article", index);
    const packagingId = entry.packagingId === undefined || entry.packagingId === null || entry.packagingId === "" ? null : uuid(entry.packagingId);
    if (entry.packagingId && !packagingId) return fail("invalid_packaging", index);
    const lot = lotFields(entry, index);
    if (!lot.ok) return lot;
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    // Cost of one unit as received (a package, or a stock unit without packaging); a donation has none.
    const unitCost = price(entry.unitCost);
    if (unitCost === undefined) return fail("invalid_unit_price", index);
    out.push({ itemId, packagingId, ...lot.value, quantity: qty, unitCost });
  }
  return { ok: true, value: { ...header.value, origin: body.origin as DirectReceiptOrigin, supplierId, reason, lines: out } };
}

// Reason asked to cancel an order or to close it short.
export function parseCloseReason(body: Record<string, unknown>): Result<string> {
  const reason = text(body.reason, 500);
  if (reason === undefined) return fail("invalid_reason");
  if (!reason) return fail("reason_required");
  return { ok: true, value: reason };
}
