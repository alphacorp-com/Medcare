// Validation of the services forms: internal requests, consumption declarations, inventories.
// Pure, unit-tested in services-input.test.ts; every route validates server-side with these.
import { occurredAt, quantity, text, uuid } from "@/lib/stock/input";
import { fail, lines, type Result } from "@/lib/logistics/purchasing-input";

const MAX_NOTES = 2000;
const MAX_REASON = 255;

const optionalUuid = (value: unknown): string | null | undefined =>
  value === undefined || value === null || value === "" ? null : (uuid(value) ?? undefined);

// ── Internal request ────────────────────────────────────────────────────────

export interface InternalRequestInput {
  // Depot of the service asking. The store it asks is the central one unless `fromLocationId` is given.
  toLocationId: string;
  fromLocationId: string | null;
  notes: string | null;
  lines: { itemId: string; quantity: number }[];
}

export function parseInternalRequest(body: Record<string, unknown>): Result<InternalRequestInput> {
  const toLocationId = uuid(body.toLocationId);
  if (!toLocationId) return fail("invalid_location");
  const fromLocationId = optionalUuid(body.fromLocationId);
  if (fromLocationId === undefined || fromLocationId === toLocationId) return fail("invalid_location");
  const notes = text(body.notes, MAX_NOTES);
  if (notes === undefined) return fail("invalid_notes");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);
  const out: InternalRequestInput["lines"] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const itemId = uuid(entry.itemId);
    if (!itemId) return fail("invalid_article", index);
    if (seen.has(itemId)) return fail("duplicate_line", index);
    seen.add(itemId);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    out.push({ itemId, quantity: qty });
  }
  return { ok: true, value: { toLocationId, fromLocationId, notes, lines: out } };
}

// Approval and serving both answer, for each line of the request, with one whole quantity
// (zero allowed: line refused, line not served). Each request line appears at most once; the
// service checks that none is missing and that the quantities respect the request.
export type LineQuantities = { lineId: string; quantity: number }[];

export function parseLineQuantities(body: Record<string, unknown>, key = "quantity"): Result<LineQuantities> {
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);
  const out: LineQuantities = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const lineId = uuid(entry.lineId);
    if (!lineId) return fail("invalid_line", index);
    if (seen.has(lineId)) return fail("duplicate_line", index);
    seen.add(lineId);
    const qty = quantity(entry[key], { allowZero: true });
    if (qty === null) return fail("invalid_quantity", index);
    out.push({ lineId, quantity: qty });
  }
  return { ok: true, value: out };
}

// ── Consumption declaration ─────────────────────────────────────────────────

export interface ConsumptionInput {
  locationId: string;
  consumedAt: Date;
  reason: string | null;
  lines: { itemId: string; quantity: number }[];
}

export function parseConsumption(body: Record<string, unknown>, now = new Date()): Result<ConsumptionInput> {
  const locationId = uuid(body.locationId);
  if (!locationId) return fail("invalid_location");
  const at = occurredAt(body.consumedAt, now);
  if (typeof at === "string") return fail(at === "future_date" ? "future_date" : "invalid_date");
  const reason = text(body.reason, MAX_REASON);
  if (reason === undefined) return fail("invalid_reason");
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);
  const out: ConsumptionInput["lines"] = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const itemId = uuid(entry.itemId);
    if (!itemId) return fail("invalid_article", index);
    if (seen.has(itemId)) return fail("duplicate_line", index);
    seen.add(itemId);
    const qty = quantity(entry.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    out.push({ itemId, quantity: qty });
  }
  return { ok: true, value: { locationId, consumedAt: at, reason, lines: out } };
}

// ── Inventory ───────────────────────────────────────────────────────────────

export interface CountOpenInput {
  locationId: string;
  notes: string | null;
}

export function parseCountOpen(body: Record<string, unknown>): Result<CountOpenInput> {
  const locationId = uuid(body.locationId);
  if (!locationId) return fail("invalid_location");
  const notes = text(body.notes, MAX_NOTES);
  if (notes === undefined) return fail("invalid_notes");
  return { ok: true, value: { locationId, notes } };
}

// Counts entered on a count: `countedQuantity` null clears a line (back to "not counted").
export type CountEntries = { lineId: string; countedQuantity: number | null }[];

export function parseCountEntries(body: Record<string, unknown>): Result<CountEntries> {
  const raw = lines(body.lines);
  if (typeof raw === "string") return fail(raw);
  const out: CountEntries = [];
  const seen = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const lineId = uuid(entry.lineId);
    if (!lineId) return fail("invalid_line", index);
    if (seen.has(lineId)) return fail("duplicate_line", index);
    seen.add(lineId);
    if (entry.countedQuantity === null || entry.countedQuantity === "") {
      out.push({ lineId, countedQuantity: null });
      continue;
    }
    const qty = quantity(entry.countedQuantity, { allowZero: true });
    if (qty === null) return fail("invalid_quantity", index);
    out.push({ lineId, countedQuantity: qty });
  }
  return { ok: true, value: out };
}
