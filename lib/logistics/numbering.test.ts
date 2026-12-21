import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatDocumentNumber } from "./numbering";

describe("formatDocumentNumber", () => {
  it("pads the sequence to four digits and keeps growing past them", () => {
    assert.equal(formatDocumentNumber("BC", 2026, 1), "BC-2026-0001");
    assert.equal(formatDocumentNumber("BR", 2026, 42), "BR-2026-0042");
    assert.equal(formatDocumentNumber("BC", 2027, 12345), "BC-2027-12345");
  });
});
