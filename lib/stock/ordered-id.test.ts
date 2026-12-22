import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orderedId } from "./ordered-id";

describe("orderedId", () => {
  it("is a version 7 UUID", () => {
    assert.match(orderedId(), /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("sorts in creation order, within one millisecond and across them", () => {
    const ids = Array.from({ length: 10_000 }, () => orderedId());
    assert.deepEqual([...ids].sort(), ids);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("stays ordered when the clock goes back, or when a millisecond overflows", () => {
    const first = orderedId(2_000_000_000_000);
    const back = orderedId(1_000_000_000_000);
    assert.ok(back > first);
    let previous = back;
    for (let i = 0; i < 5_000; i++) {
      const next = orderedId(1_000_000_000_000);
      assert.ok(next > previous);
      previous = next;
    }
  });
});
