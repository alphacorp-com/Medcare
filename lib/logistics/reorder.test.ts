import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { suggestedQuantity } from "./reorder";

describe("suggestedQuantity", () => {
  it("brings the stock back to twice the threshold", () => {
    assert.equal(suggestedQuantity(10, 50, 0), 90);
    assert.equal(suggestedQuantity(50, 50, 0), 50);
  });

  it("does not count what is already on order twice", () => {
    assert.equal(suggestedQuantity(10, 50, 90), 0);
    assert.equal(suggestedQuantity(10, 50, 40), 50);
  });

  it("proposes nothing above the threshold or without a threshold", () => {
    assert.equal(suggestedQuantity(51, 50, 0), 0);
    assert.equal(suggestedQuantity(0, 0, 0), 0);
  });

  it("rounds up to whole units", () => {
    assert.equal(suggestedQuantity(0.5, 3, 0), 6);
    assert.equal(suggestedQuantity(0.5, 3.2, 0), 6);
  });
});
