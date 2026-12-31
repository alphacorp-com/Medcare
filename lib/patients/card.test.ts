import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CARD_PREFIX, cardPayload, parseCardScan } from "@/lib/patients/card";
import { qrMatrix } from "@/lib/patients/card-qr";

describe("cardPayload", () => {
  it("holds the patient number and nothing else", () => {
    assert.equal(cardPayload("100000123"), "MEDCARE:P:100000123");
  });

  it("refuses a number that could not be read back", () => {
    for (const ipp of ["", " 100000123", "10 00", "a".repeat(21), "10\n00", "-100", "10;DROP"]) assert.equal(cardPayload(ipp), null, JSON.stringify(ipp));
  });
});

describe("parseCardScan", () => {
  it("reads back what a card holds", () => {
    for (const ipp of ["100000123", "HCY-2024/0012", "A1"]) assert.equal(parseCardScan(cardPayload(ipp)), ipp, ipp);
  });

  it("accepts a number typed by hand, and a reader's stray spaces or lower-case prefix", () => {
    assert.equal(parseCardScan("100000123"), "100000123");
    assert.equal(parseCardScan("  MEDCARE:P:100000123\r\n"), "100000123");
    assert.equal(parseCardScan("medcare:p:100000123"), "100000123");
  });

  it("refuses anything that is not a patient number", () => {
    for (const raw of [null, undefined, 100000123, "", "   ", CARD_PREFIX, "MEDCARE:S:12", "https://example.com/p/1", "100000123' OR '1'='1", "%", "a".repeat(21), `${CARD_PREFIX}${CARD_PREFIX}1`]) {
      assert.equal(parseCardScan(raw), null, JSON.stringify(raw));
    }
  });
});

describe("qrMatrix", () => {
  it("gives a square of dark runs that stay inside it", () => {
    const matrix = qrMatrix("MEDCARE:P:100000123");
    assert.ok(matrix.size >= 21);
    assert.ok(matrix.runs.length > 0);
    for (const run of matrix.runs) {
      assert.ok(run.row >= 0 && run.row < matrix.size);
      assert.ok(run.column >= 0 && run.length > 0 && run.column + run.length <= matrix.size);
    }
  });

  it("starts with the finder pattern: seven dark modules at the top left", () => {
    const first = qrMatrix("MEDCARE:P:100000123").runs.find((run) => run.row === 0);
    assert.deepEqual(first, { row: 0, column: 0, length: 7 });
  });

  it("is the same for the same text, and differs for another patient", () => {
    assert.deepEqual(qrMatrix("MEDCARE:P:100000123"), qrMatrix("MEDCARE:P:100000123"));
    assert.notDeepEqual(qrMatrix("MEDCARE:P:100000123"), qrMatrix("MEDCARE:P:100000124"));
  });
});
