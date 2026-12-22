import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ageBucket, invoiceSubtotal, invoiceTotal, lineDiscrepancies, outstanding, statusAfterPayment } from "./finance-math";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("invoice amounts", () => {
  it("adds the lines to the cent, then the tax typed on the invoice", () => {
    const subtotal = invoiceSubtotal([{ quantity: 3, unitPrice: 33.33 }, { quantity: 2, unitPrice: 0.1 }]);
    assert.equal(subtotal, 100.19);
    assert.equal(invoiceTotal(subtotal, 19.29), 119.48);
  });
});

describe("lineDiscrepancies", () => {
  const order = { unitPrice: 5000, receivedQuantity: 5, invoicedQuantity: 2 };

  it("accepts a line that bills what was received and not yet billed, at the ordered price", () => {
    assert.deepEqual(lineDiscrepancies({ quantity: 3, unitPrice: 5000 }, order), []);
  });

  it("accepts billing less than received: the rest is billed later", () => {
    assert.deepEqual(lineDiscrepancies({ quantity: 1, unitPrice: 5000 }, order), []);
  });

  it("flags billing more than was received and not yet billed", () => {
    assert.deepEqual(lineDiscrepancies({ quantity: 4, unitPrice: 5000 }, order), ["quantity_over"]);
  });

  it("flags a price that differs, up or down, and both problems together", () => {
    assert.deepEqual(lineDiscrepancies({ quantity: 3, unitPrice: 4900 }, order), ["price_differs"]);
    assert.deepEqual(lineDiscrepancies({ quantity: 3, unitPrice: 5100 }, order), ["price_differs"]);
    assert.deepEqual(lineDiscrepancies({ quantity: 9, unitPrice: 1 }, order), ["quantity_over", "price_differs"]);
  });

  it("flags a line that matches no order line", () => {
    assert.deepEqual(lineDiscrepancies({ quantity: 1, unitPrice: 10 }, null), ["unmatched"]);
  });
});

describe("ageBucket", () => {
  const today = day("2026-12-23");
  it("puts an invoice in the bucket of its lateness", () => {
    assert.equal(ageBucket(null, today), "not_due");
    assert.equal(ageBucket(day("2026-12-23"), today), "not_due");
    assert.equal(ageBucket(day("2027-01-10"), today), "not_due");
    assert.equal(ageBucket(day("2026-12-22"), today), "d0_30");
    assert.equal(ageBucket(day("2026-11-23"), today), "d0_30");
    assert.equal(ageBucket(day("2026-11-22"), today), "d31_60");
    assert.equal(ageBucket(day("2026-10-24"), today), "d31_60");
    assert.equal(ageBucket(day("2026-10-23"), today), "d61_plus");
  });
});

describe("payment status", () => {
  it("is paid only when nothing is left to pay", () => {
    assert.equal(outstanding(100, 40.1), 59.9);
    assert.equal(statusAfterPayment(100, 40), "partially_paid");
    assert.equal(statusAfterPayment(100, 100), "paid");
    assert.equal(statusAfterPayment(0.3, 0.1 + 0.2), "paid");
  });
});
