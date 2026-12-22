import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_RECIPE_LINES, parseRecipe } from "./recipes-input";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const L = "33333333-3333-4333-8333-333333333333";

describe("parseRecipe", () => {
  it("accepts a list of lines, or an empty list to remove the recipe", () => {
    assert.deepEqual(parseRecipe({ lines: [{ itemId: A, locationId: L, quantity: 2 }, { itemId: B, locationId: L, quantity: "1" }] }), { ok: true, value: [{ itemId: A, locationId: L, quantity: 2 }, { itemId: B, locationId: L, quantity: 1 }] });
    assert.deepEqual(parseRecipe({ lines: [] }), { ok: true, value: [] });
  });

  it("refuses anything but a list, and too long a list", () => {
    for (const lines of [undefined, "x", {}, null]) assert.deepEqual(parseRecipe({ lines }), { ok: false, error: "invalid_lines" });
    assert.deepEqual(parseRecipe({ lines: Array.from({ length: MAX_RECIPE_LINES + 1 }, () => ({})) }), { ok: false, error: "too_many_lines" });
  });

  it("points at the offending line", () => {
    const ok = { itemId: A, locationId: L, quantity: 1 };
    assert.deepEqual(parseRecipe({ lines: [ok, "x"] }), { ok: false, error: "invalid_line", line: 1 });
    assert.deepEqual(parseRecipe({ lines: [{ ...ok, itemId: "no" }] }), { ok: false, error: "invalid_article", line: 0 });
    assert.deepEqual(parseRecipe({ lines: [{ ...ok, locationId: 3 }] }), { ok: false, error: "invalid_location", line: 0 });
    for (const quantity of [0, -1, 1.5, "abc", null, 2_000_000]) assert.deepEqual(parseRecipe({ lines: [{ ...ok, quantity }] }), { ok: false, error: "invalid_quantity", line: 0 }, String(quantity));
    assert.deepEqual(parseRecipe({ lines: [ok, { ...ok, locationId: B }] }), { ok: false, error: "duplicate_line", line: 1 });
  });
});
