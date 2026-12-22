import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { nextAverageCost, roundCost, stockValue } from "./average-cost";

describe("nextAverageCost", () => {
  it("weights the new receipt by the stock already held", () => {
    // 100 units at 10, then 300 at 20: (1000 + 6000) / 400
    assert.equal(nextAverageCost({ stock: 100, averageCost: 10, quantity: 300, unitCost: 20 }), 17.5);
  });

  it("sets the average at the first costed receipt, whatever the uncosted stock held before", () => {
    assert.equal(nextAverageCost({ stock: 50, averageCost: null, quantity: 100, unitCost: 16.33 }), 16.33);
  });

  it("starts again from the receipt cost when the stock was empty", () => {
    assert.equal(nextAverageCost({ stock: 0, averageCost: 99, quantity: 10, unitCost: 5 }), 5);
  });

  it("leaves the average unchanged for a receipt without cost (donation, allocation)", () => {
    assert.equal(nextAverageCost({ stock: 100, averageCost: 12.5, quantity: 40, unitCost: null }), 12.5);
    assert.equal(nextAverageCost({ stock: 0, averageCost: null, quantity: 40, unitCost: null }), null);
  });

  it("keeps four decimals and no floating-point noise", () => {
    assert.equal(roundCost(0.1 + 0.2), 0.3);
    assert.equal(nextAverageCost({ stock: 3, averageCost: 1, quantity: 3, unitCost: 1.3333 }), 1.1667);
  });

  it("accepts a zero cost: a free purchase lowers the average", () => {
    assert.equal(nextAverageCost({ stock: 100, averageCost: 10, quantity: 100, unitCost: 0 }), 5);
  });
});

describe("stockValue", () => {
  it("values a quantity to the cent, and nothing without a cost", () => {
    assert.equal(stockValue(300, 16.3333), 4899.99);
    assert.equal(stockValue(10, null), null);
    assert.equal(stockValue(0, 5), 0);
  });
});
