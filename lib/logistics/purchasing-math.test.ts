import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { costPerStockUnit, lineTotal, orderTotal, orderedUnits, remainingUnits, statusAfterReceipt } from "./purchasing-math";

const line = (over: Partial<Parameters<typeof orderedUnits>[0] & { unitPrice: number; receivedUnits: number }> = {}) => ({ quantity: 3, unitsPerPackage: 100, unitPrice: 5000, receivedUnits: 0, ...over });

describe("purchase order maths", () => {
  it("expresses an order line in stock units", () => {
    assert.equal(orderedUnits(line()), 300);
    assert.equal(orderedUnits(line({ unitsPerPackage: 1, quantity: 12 })), 12);
  });

  it("totals lines and orders to the cent", () => {
    assert.equal(lineTotal({ quantity: 3, unitPrice: 33.33 }), 99.99);
    assert.equal(orderTotal([{ quantity: 3, unitPrice: 5000 }, { quantity: 1, unitPrice: 0.1 }, { quantity: 1, unitPrice: 0.2 }]), 15000.3);
  });

  it("prices one stock unit from the package", () => {
    assert.equal(costPerStockUnit(5000, 100), 50);
    assert.equal(costPerStockUnit(1000, 3), 333.33);
  });

  it("knows what is left to receive and never goes negative", () => {
    assert.equal(remainingUnits(line({ receivedUnits: 120 })), 180);
    assert.equal(remainingUnits(line({ receivedUnits: 400 })), 0);
  });

  it("is received only when every line is complete", () => {
    assert.equal(statusAfterReceipt([line({ receivedUnits: 300 }), line({ receivedUnits: 299 })]), "partially_received");
    assert.equal(statusAfterReceipt([line({ receivedUnits: 300 }), line({ receivedUnits: 300 })]), "received");
  });
});
