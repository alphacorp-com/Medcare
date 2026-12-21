import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCloseReason, parseDirectReceipt, parseOrder, parseOrderReceipt } from "./purchasing-input";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = new Date("2026-12-22T10:00:00Z");
const orderLine = { itemId: ID(1), quantity: 3, unitPrice: "5000" };
const directLine = { itemId: ID(1), lotNumber: "a1", expiryDate: "2028-01-31", quantity: 10, unitCost: 25 };

describe("parseOrder", () => {
  it("accepts a supplier and priced lines", () => {
    const parsed = parseOrder({ supplierId: ID(9), lines: [orderLine, { ...orderLine, packagingId: ID(2) }] });
    assert.equal(parsed.ok && parsed.value.lines.length, 2);
    assert.equal(parsed.ok && parsed.value.lines[0].unitPrice, 5000);
  });

  it("refuses what is missing or malformed, naming the line", () => {
    assert.deepEqual(parseOrder({ lines: [orderLine] }), { ok: false, error: "invalid_supplier" });
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [] }), { ok: false, error: "invalid_lines" });
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [orderLine, { ...orderLine, itemId: "x" }] }), { ok: false, error: "invalid_article", line: 1 });
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [{ ...orderLine, quantity: 1.5 }] }), { ok: false, error: "invalid_quantity", line: 0 });
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [{ ...orderLine, unitPrice: -1 }] }), { ok: false, error: "invalid_unit_price", line: 0 });
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [{ ...orderLine, unitPrice: undefined }] }), { ok: false, error: "invalid_unit_price", line: 0 });
  });

  it("refuses the same article and packaging twice", () => {
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: [orderLine, orderLine] }), { ok: false, error: "invalid_lines", line: 1 });
  });

  it("caps the number of lines", () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ ...orderLine, itemId: ID(i + 1) }));
    assert.deepEqual(parseOrder({ supplierId: ID(9), lines: many }), { ok: false, error: "too_many_lines" });
  });
});

describe("parseOrderReceipt", () => {
  const line = { orderLineId: ID(5), lotNumber: "b2", quantity: 2 };

  it("takes lot numbers in upper case and the date as noon on that day", () => {
    const parsed = parseOrderReceipt({ receivedAt: "2026-12-20", lines: [line] }, now);
    assert.equal(parsed.ok && parsed.value.lines[0].lotNumber, "B2");
    assert.equal(parsed.ok && parsed.value.receivedAt.toISOString(), "2026-12-20T12:00:00.000Z");
  });

  it("allows one order line in two lots, not twice in the same lot", () => {
    assert.equal(parseOrderReceipt({ lines: [line, { ...line, lotNumber: "c3" }] }, now).ok, true);
    assert.deepEqual(parseOrderReceipt({ lines: [line, line] }, now), { ok: false, error: "duplicate_order_line", line: 1 });
  });

  it("refuses a future date, a missing lot and a fractional quantity", () => {
    assert.deepEqual(parseOrderReceipt({ receivedAt: "2026-12-30", lines: [line] }, now), { ok: false, error: "future_date" });
    assert.deepEqual(parseOrderReceipt({ lines: [{ ...line, lotNumber: "" }] }, now), { ok: false, error: "invalid_lot_number", line: 0 });
    assert.deepEqual(parseOrderReceipt({ lines: [{ ...line, quantity: 0.5 }] }, now), { ok: false, error: "invalid_quantity", line: 0 });
  });
});

describe("parseDirectReceipt", () => {
  const base = { origin: "donation", reason: "Don de l'ONG X", lines: [directLine] };

  it("accepts an entry without an order when it says why", () => {
    const parsed = parseDirectReceipt(base, now);
    assert.equal(parsed.ok && parsed.value.origin, "donation");
    assert.equal(parsed.ok && parsed.value.lines[0].unitCost, 25);
  });

  it("requires a reason: it is what the report of entries without an order shows", () => {
    assert.deepEqual(parseDirectReceipt({ ...base, reason: "  " }, now), { ok: false, error: "reason_required" });
    assert.deepEqual(parseDirectReceipt({ ...base, reason: undefined }, now), { ok: false, error: "reason_required" });
  });

  it("does not accept an order as the origin of a direct entry", () => {
    assert.deepEqual(parseDirectReceipt({ ...base, origin: "purchase_order" }, now), { ok: false, error: "invalid_origin" });
  });

  it("lets a donation come without a cost but refuses a negative one", () => {
    assert.equal(parseDirectReceipt({ ...base, lines: [{ ...directLine, unitCost: undefined }] }, now).ok, true);
    assert.deepEqual(parseDirectReceipt({ ...base, lines: [{ ...directLine, unitCost: -2 }] }, now), { ok: false, error: "invalid_unit_price", line: 0 });
  });
});

describe("parseCloseReason", () => {
  it("is required", () => {
    assert.deepEqual(parseCloseReason({ reason: "" }), { ok: false, error: "reason_required" });
    assert.deepEqual(parseCloseReason({ reason: " Fournisseur en rupture " }), { ok: true, value: "Fournisseur en rupture" });
  });
});
