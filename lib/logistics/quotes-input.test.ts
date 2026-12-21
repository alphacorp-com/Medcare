import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePriceRequest, parseQuote } from "./quotes-input";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const line = { itemId: ID(1), quantity: 5 };

describe("parsePriceRequest", () => {
  it("accepts suppliers and lines without prices", () => {
    const parsed = parsePriceRequest({ supplierIds: [ID(8), ID(9)], lines: [line] });
    assert.equal(parsed.ok && parsed.value.supplierIds.length, 2);
  });

  it("needs at least one supplier, valid and without duplicates", () => {
    for (const supplierIds of [[], undefined, ["x"], [ID(8), ID(8)]]) {
      assert.deepEqual(parsePriceRequest({ supplierIds, lines: [line] }), { ok: false, error: "invalid_suppliers" });
    }
  });

  it("refuses bad lines, naming the line", () => {
    assert.deepEqual(parsePriceRequest({ supplierIds: [ID(8)], lines: [] }), { ok: false, error: "invalid_lines" });
    assert.deepEqual(parsePriceRequest({ supplierIds: [ID(8)], lines: [line, { ...line, quantity: 0 }] }), { ok: false, error: "invalid_quantity", line: 1 });
    assert.deepEqual(parsePriceRequest({ supplierIds: [ID(8)], lines: [line, line] }), { ok: false, error: "invalid_lines", line: 1 });
  });
});

describe("parseQuote", () => {
  const quoted = { itemId: ID(1), quantity: 2, unitPrice: 100 };

  it("takes the supplier's reference, validity and the request it answers", () => {
    const parsed = parseQuote({ supplierId: ID(8), requestId: ID(7), reference: " DV-77 ", validUntil: "2027-01-31", lines: [quoted] });
    assert.equal(parsed.ok && parsed.value.reference, "DV-77");
    assert.equal(parsed.ok && parsed.value.requestId, ID(7));
    assert.equal(parsed.ok && parsed.value.validUntil?.toISOString().slice(0, 10), "2027-01-31");
  });

  it("works without a request and refuses a malformed one", () => {
    assert.equal(parseQuote({ supplierId: ID(8), lines: [quoted] }).ok, true);
    assert.deepEqual(parseQuote({ supplierId: ID(8), requestId: "x", lines: [quoted] }), { ok: false, error: "invalid_request" });
  });

  it("refuses an unpriced line and a bad validity date", () => {
    assert.deepEqual(parseQuote({ supplierId: ID(8), lines: [{ itemId: ID(1), quantity: 1 }] }), { ok: false, error: "invalid_unit_price", line: 0 });
    assert.deepEqual(parseQuote({ supplierId: ID(8), validUntil: "not a date", lines: [quoted] }), { ok: false, error: "invalid_expected_date" });
  });
});
