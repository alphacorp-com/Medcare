// Validation of price requests and supplier quotes. Pure, unit-tested in quotes-input.test.ts.
import { quantity, text, uuid } from "@/lib/stock/input";
import { fail, lines, parseOrder, type OrderLineInput, type Result } from "@/lib/logistics/purchasing-input";

const MAX_SUPPLIERS = 20;
const MAX_NOTES = 2000;
const MAX_REFERENCE = 80;

export interface PriceRequestInput {
  supplierIds: string[];
  notes: string | null;
  lines: { itemId: string; packagingId: string | null; quantity: number }[];
}

export function parsePriceRequest(body: Record<string, unknown>): Result<PriceRequestInput> {
  const rawSuppliers = body.supplierIds;
  if (!Array.isArray(rawSuppliers) || rawSuppliers.length === 0 || rawSuppliers.length > MAX_SUPPLIERS) return fail("invalid_suppliers");
  const supplierIds = rawSuppliers.map(uuid);
  if (supplierIds.some((id) => !id) || new Set(supplierIds).size !== supplierIds.length) return fail("invalid_suppliers");
  const notes = text(body.notes, MAX_NOTES);
  if (notes === undefined) return fail("invalid_notes");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);

  const out: PriceRequestInput["lines"] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const itemId = uuid(entry.itemId);
    if (!itemId) return fail("invalid_article", index);
    const packagingId = entry.packagingId === undefined || entry.packagingId === null || entry.packagingId === "" ? null : uuid(entry.packagingId);
    if (entry.packagingId && !packagingId) return fail("invalid_packaging", index);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    const key = `${itemId}:${packagingId ?? ""}`;
    if (seen.has(key)) return fail("invalid_lines", index);
    seen.add(key);
    out.push({ itemId, packagingId, quantity: qty });
  }
  return { ok: true, value: { supplierIds: supplierIds as string[], notes, lines: out } };
}

export interface QuoteInput {
  supplierId: string;
  requestId: string | null;
  reference: string | null;
  validUntil: Date | null;
  notes: string | null;
  lines: OrderLineInput[];
}

// A quote has the shape of an order (supplier, priced lines) plus the supplier's reference, the
// request it answers and its validity date.
export function parseQuote(body: Record<string, unknown>): Result<QuoteInput> {
  const base = parseOrder({ ...body, expectedAt: body.validUntil });
  if (!base.ok) return base.error === "invalid_expected_date" ? fail("invalid_expected_date") : base;
  const reference = text(body.reference, MAX_REFERENCE);
  if (reference === undefined) return fail("invalid_reference");
  const requestId = body.requestId === undefined || body.requestId === null || body.requestId === "" ? null : uuid(body.requestId);
  if (body.requestId && !requestId) return fail("invalid_request");
  const { supplierId, expectedAt, notes, lines: quoted } = base.value;
  return { ok: true, value: { supplierId, requestId, reference, validUntil: expectedAt, notes, lines: quoted } };
}

