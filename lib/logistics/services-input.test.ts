import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseConsumption, parseCountEntries, parseCountOpen, parseInternalRequest, parseLineQuantities } from "./services-input";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-23T10:00:00Z");

describe("parseInternalRequest", () => {
  const valid = { toLocationId: A, lines: [{ itemId: B, quantity: "5" }] };

  it("accepts a request to the central store (no source given)", () => {
    assert.deepEqual(parseInternalRequest(valid), { ok: true, value: { toLocationId: A, fromLocationId: null, notes: null, lines: [{ itemId: B, quantity: 5 }] } });
  });

  it("refuses a missing, malformed or identical depot", () => {
    assert.deepEqual(parseInternalRequest({ ...valid, toLocationId: "x" }), { ok: false, error: "invalid_location" });
    assert.deepEqual(parseInternalRequest({ ...valid, fromLocationId: "x" }), { ok: false, error: "invalid_location" });
    assert.deepEqual(parseInternalRequest({ ...valid, fromLocationId: A }), { ok: false, error: "invalid_location" });
  });

  it("refuses empty lines, a repeated article and quantities that are not positive whole numbers", () => {
    assert.deepEqual(parseInternalRequest({ ...valid, lines: [] }), { ok: false, error: "invalid_lines" });
    assert.deepEqual(parseInternalRequest({ ...valid, lines: [{ itemId: B, quantity: 1 }, { itemId: B, quantity: 2 }] }), { ok: false, error: "duplicate_line", line: 1 });
    for (const quantity of [0, -1, 1.5, "abc", undefined]) {
      assert.deepEqual(parseInternalRequest({ ...valid, lines: [{ itemId: B, quantity }] }), { ok: false, error: "invalid_quantity", line: 0 }, String(quantity));
    }
    assert.deepEqual(parseInternalRequest({ ...valid, lines: [{ itemId: "x", quantity: 1 }] }), { ok: false, error: "invalid_article", line: 0 });
  });
});

describe("parseLineQuantities", () => {
  it("accepts zero (line refused or not served) and refuses repeats and fractions", () => {
    assert.deepEqual(parseLineQuantities({ lines: [{ lineId: A, quantity: 0 }, { lineId: B, quantity: "3" }] }), { ok: true, value: [{ lineId: A, quantity: 0 }, { lineId: B, quantity: 3 }] });
    assert.deepEqual(parseLineQuantities({ lines: [{ lineId: A, quantity: 1 }, { lineId: A, quantity: 2 }] }), { ok: false, error: "duplicate_line", line: 1 });
    assert.deepEqual(parseLineQuantities({ lines: [{ lineId: A, quantity: 1.5 }] }), { ok: false, error: "invalid_quantity", line: 0 });
    assert.deepEqual(parseLineQuantities({ lines: [{ lineId: "x", quantity: 1 }] }), { ok: false, error: "invalid_line", line: 0 });
    assert.deepEqual(parseLineQuantities({}), { ok: false, error: "invalid_lines" });
  });
});

describe("parseConsumption", () => {
  const valid = { locationId: A, lines: [{ itemId: B, quantity: 2 }] };

  it("defaults to now and refuses a future day", () => {
    const parsed = parseConsumption(valid, NOW);
    assert.ok(parsed.ok && parsed.value.consumedAt.getTime() === NOW.getTime() && parsed.value.reason === null);
    assert.deepEqual(parseConsumption({ ...valid, consumedAt: "2026-12-24" }, NOW), { ok: false, error: "future_date" });
    assert.deepEqual(parseConsumption({ ...valid, consumedAt: "nope" }, NOW), { ok: false, error: "invalid_date" });
  });

  it("refuses a bad depot, a too long reason, repeats and non-positive quantities", () => {
    assert.deepEqual(parseConsumption({ ...valid, locationId: undefined }, NOW), { ok: false, error: "invalid_location" });
    assert.deepEqual(parseConsumption({ ...valid, reason: "x".repeat(256) }, NOW), { ok: false, error: "invalid_reason" });
    assert.deepEqual(parseConsumption({ ...valid, lines: [{ itemId: B, quantity: 1 }, { itemId: B, quantity: 1 }] }, NOW), { ok: false, error: "duplicate_line", line: 1 });
    assert.deepEqual(parseConsumption({ ...valid, lines: [{ itemId: B, quantity: 0 }] }, NOW), { ok: false, error: "invalid_quantity", line: 0 });
  });
});

describe("inventory input", () => {
  it("opens a count on a depot", () => {
    assert.deepEqual(parseCountOpen({ locationId: A, notes: " fin d'année " }), { ok: true, value: { locationId: A, notes: "fin d'année" } });
    assert.deepEqual(parseCountOpen({ locationId: "x" }), { ok: false, error: "invalid_location" });
  });

  it("takes counted quantities, zero included, and null to clear a line", () => {
    assert.deepEqual(parseCountEntries({ lines: [{ lineId: A, countedQuantity: 0 }, { lineId: B, countedQuantity: "7" }, { lineId: C, countedQuantity: null }] }), {
      ok: true,
      value: [{ lineId: A, countedQuantity: 0 }, { lineId: B, countedQuantity: 7 }, { lineId: C, countedQuantity: null }],
    });
  });

  it("refuses negatives, fractions, a missing value and repeated lines", () => {
    for (const countedQuantity of [-1, 2.5, "abc", undefined]) {
      assert.deepEqual(parseCountEntries({ lines: [{ lineId: A, countedQuantity }] }), { ok: false, error: "invalid_quantity", line: 0 }, String(countedQuantity));
    }
    assert.deepEqual(parseCountEntries({ lines: [{ lineId: A, countedQuantity: 1 }, { lineId: A, countedQuantity: 2 }] }), { ok: false, error: "duplicate_line", line: 1 });
  });
});
