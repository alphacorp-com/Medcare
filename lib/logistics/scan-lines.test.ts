import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addScannedLine, receiptTarget } from "./scan-lines";

const blank = () => ({ itemId: "", packagingId: "", quantity: "", price: "", lotNumber: "", expiryDate: "" });

describe("addScannedLine", () => {
  it("fills the empty line first, then counts up", () => {
    let lines = addScannedLine([blank()], { itemId: "a", packagingId: null }, {}, false, blank);
    assert.deepEqual(lines.map((l) => [l.itemId, l.quantity]), [["a", "1"]]);
    lines = addScannedLine(lines, { itemId: "a", packagingId: null }, {}, false, blank);
    assert.deepEqual(lines.map((l) => [l.itemId, l.quantity]), [["a", "2"]]);
  });

  it("keeps a box and a unit of the same article on separate lines", () => {
    let lines = addScannedLine([blank()], { itemId: "a", packagingId: null }, {}, false, blank);
    lines = addScannedLine(lines, { itemId: "a", packagingId: "box" }, {}, false, blank);
    assert.deepEqual(lines.map((l) => [l.packagingId, l.quantity]), [["", "1"], ["box", "1"]]);
  });

  it("with lots, puts each lot on its own line with its expiry", () => {
    let lines = addScannedLine([blank()], { itemId: "a", packagingId: null }, { lot: "L1", expiry: "2027-01-31" }, true, blank);
    lines = addScannedLine(lines, { itemId: "a", packagingId: null }, { lot: "L1", expiry: "2027-01-31" }, true, blank);
    lines = addScannedLine(lines, { itemId: "a", packagingId: null }, { lot: "L2", expiry: "2027-06-30" }, true, blank);
    assert.deepEqual(lines.map((l) => [l.lotNumber, l.expiryDate, l.quantity]), [["L1", "2027-01-31", "2"], ["L2", "2027-06-30", "1"]]);
  });

  it("ignores lots in forms without lots (orders)", () => {
    let lines = addScannedLine([blank()], { itemId: "a", packagingId: null }, { lot: "L1" }, false, blank);
    lines = addScannedLine(lines, { itemId: "a", packagingId: null }, { lot: "L2" }, false, blank);
    assert.deepEqual(lines.map((l) => [l.lotNumber, l.quantity]), [["", "2"]]);
  });
});

describe("receiptTarget", () => {
  const lines = [
    { id: "box", itemId: "a", packagingId: "p10", unitsPerPackage: 10, orderedUnits: 50, receivedUnits: 0 },
    { id: "units", itemId: "b", packagingId: null, unitsPerPackage: 1, orderedUnits: 30, receivedUnits: 0 },
  ];

  it("counts a scanned box on the line ordered by the box", () => {
    assert.deepEqual(receiptTarget(lines, { itemId: "a", packagingId: "p10", unitsPerPackage: 10 }, {}), { lineId: "box", increment: 1 });
  });

  it("counts the content of a box on a line ordered in stock units", () => {
    assert.deepEqual(receiptTarget(lines, { itemId: "b", packagingId: "p6", unitsPerPackage: 6 }, {}), { lineId: "units", increment: 6 });
  });

  it("leaves a unit scanned on a line ordered by the box to the user", () => {
    assert.equal(receiptTarget(lines, { itemId: "a", packagingId: null, unitsPerPackage: null }, {}), null);
  });

  it("stops when the line is fully entered", () => {
    assert.equal(receiptTarget(lines, { itemId: "a", packagingId: "p10", unitsPerPackage: 10 }, { box: 5 }), null);
  });
});
