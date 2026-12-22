import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseInvoice, parsePayment, parseValidation } from "./finance-input";

const S = "11111111-1111-4111-8111-111111111111";
const O = "22222222-2222-4222-8222-222222222222";
const L = "33333333-3333-4333-8333-333333333333";
const I = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-24T10:00:00Z");

const valid = { supplierId: S, orderId: O, supplierRef: " F-2026/118 ", invoiceDate: "2026-12-20", dueDate: "2027-01-19", taxAmount: "192.5", total: "10192.5", lines: [{ orderLineId: L, quantity: 2, unitPrice: 5000 }] };

describe("parseInvoice", () => {
  it("accepts an invoice from an order line, with the tax typed on it", () => {
    const parsed = parseInvoice(valid, NOW);
    assert.ok(parsed.ok);
    assert.equal(parsed.value.supplierRef, "F-2026/118");
    assert.equal(parsed.value.taxAmount, 192.5);
    assert.equal(parsed.value.total, 10192.5);
    assert.deepEqual(parsed.value.lines, [{ orderLineId: L, itemId: null, packagingId: null, quantity: 2, unitPrice: 5000 }]);
  });

  it("accepts a line without order line when it names its article", () => {
    const parsed = parseInvoice({ ...valid, orderId: null, lines: [{ itemId: I, quantity: 1, unitPrice: 0 }] }, NOW);
    assert.ok(parsed.ok && parsed.value.lines[0].itemId === I && parsed.value.lines[0].unitPrice === 0);
  });

  it("refuses a missing supplier, reference or date, and a date in the future", () => {
    assert.deepEqual(parseInvoice({ ...valid, supplierId: "x" }, NOW), { ok: false, error: "invalid_supplier" });
    assert.deepEqual(parseInvoice({ ...valid, supplierRef: " " }, NOW), { ok: false, error: "reference_required" });
    assert.deepEqual(parseInvoice({ ...valid, supplierRef: "x".repeat(61) }, NOW), { ok: false, error: "invalid_reference" });
    assert.deepEqual(parseInvoice({ ...valid, invoiceDate: undefined }, NOW), { ok: false, error: "invalid_date" });
    assert.deepEqual(parseInvoice({ ...valid, invoiceDate: "2026-12-25" }, NOW), { ok: false, error: "future_date" });
  });

  it("refuses a due date before the invoice date", () => {
    assert.deepEqual(parseInvoice({ ...valid, dueDate: "2026-12-19" }, NOW), { ok: false, error: "invalid_due_date" });
    assert.ok(parseInvoice({ ...valid, dueDate: "" }, NOW).ok);
  });

  it("refuses negative or absurd amounts, and a zero or missing total", () => {
    assert.deepEqual(parseInvoice({ ...valid, taxAmount: -1 }, NOW), { ok: false, error: "invalid_tax" });
    assert.deepEqual(parseInvoice({ ...valid, total: 0 }, NOW), { ok: false, error: "invalid_total" });
    assert.deepEqual(parseInvoice({ ...valid, total: undefined }, NOW), { ok: false, error: "invalid_total" });
    assert.deepEqual(parseInvoice({ ...valid, total: 1e12 }, NOW), { ok: false, error: "invalid_total" });
    assert.deepEqual(parseInvoice({ ...valid, lines: [{ orderLineId: L, quantity: 1, unitPrice: -5 }] }, NOW), { ok: false, error: "invalid_unit_price", line: 0 });
  });

  it("refuses an order line without an order, a line naming nothing, repeats and bad quantities", () => {
    assert.deepEqual(parseInvoice({ ...valid, orderId: null }, NOW), { ok: false, error: "invalid_order_line", line: 0 });
    assert.deepEqual(parseInvoice({ ...valid, orderId: "x" }, NOW), { ok: false, error: "invalid_order" });
    assert.deepEqual(parseInvoice({ ...valid, orderId: null, lines: [{ quantity: 1, unitPrice: 1 }] }, NOW), { ok: false, error: "invalid_article", line: 0 });
    assert.deepEqual(parseInvoice({ ...valid, lines: [{ orderLineId: L, quantity: 1, unitPrice: 1 }, { orderLineId: L, quantity: 1, unitPrice: 1 }] }, NOW), { ok: false, error: "duplicate_line", line: 1 });
    for (const quantity of [0, -1, 1.5, "x"]) assert.deepEqual(parseInvoice({ ...valid, lines: [{ orderLineId: L, quantity, unitPrice: 1 }] }, NOW), { ok: false, error: "invalid_quantity", line: 0 }, String(quantity));
    assert.deepEqual(parseInvoice({ ...valid, lines: [] }, NOW), { ok: false, error: "invalid_lines" });
  });
});

describe("parsePayment", () => {
  it("defaults to today and accepts the four methods", () => {
    const parsed = parsePayment({ amount: "2500.5", method: "mobile_money" }, NOW);
    assert.ok(parsed.ok && parsed.value.amount === 2500.5 && parsed.value.paidAt.toISOString() === "2026-12-24T00:00:00.000Z" && parsed.value.reference === null);
    for (const method of ["cash", "bank_transfer", "cheque", "mobile_money"]) assert.ok(parsePayment({ amount: 1, method }, NOW).ok, method);
  });

  it("refuses a non-positive amount, an unknown method and a future date", () => {
    assert.deepEqual(parsePayment({ amount: 0, method: "cash" }, NOW), { ok: false, error: "invalid_amount" });
    assert.deepEqual(parsePayment({ amount: -5, method: "cash" }, NOW), { ok: false, error: "invalid_amount" });
    assert.deepEqual(parsePayment({ amount: 5, method: "card" }, NOW), { ok: false, error: "invalid_method" });
    assert.deepEqual(parsePayment({ amount: 5, method: "cash", paidAt: "2026-12-25" }, NOW), { ok: false, error: "future_date" });
    assert.deepEqual(parsePayment({ amount: 5, method: "cash", reference: "x".repeat(81) }, NOW), { ok: false, error: "invalid_reference" });
  });
});

describe("parseValidation", () => {
  it("takes an optional reason", () => {
    assert.deepEqual(parseValidation({}), { ok: true, value: { reason: null } });
    assert.deepEqual(parseValidation({ reason: " Remise convenue " }), { ok: true, value: { reason: "Remise convenue" } });
    assert.deepEqual(parseValidation({ reason: "x".repeat(501) }), { ok: false, error: "invalid_reason" });
  });
});
