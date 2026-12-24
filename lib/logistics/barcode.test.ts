import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GS, describeRaw, gtinCheckDigitOk, parseScan } from "./barcode";
import { CODE128_PATTERNS, code128Values, code128Widths } from "./code128";

describe("parseScan", () => {
  it("reads an EAN-13 as a 14-digit GTIN", () => {
    assert.deepEqual(parseScan("4006381333931"), { code: "04006381333931", kind: "gtin", gtin: "04006381333931" });
  });

  it("matches the EAN-13 of a box and the GTIN of its DataMatrix", () => {
    const ean = parseScan("4006381333931")!;
    const dm = parseScan(`]d2010400638133393117271231${GS}10AB12`)!;
    assert.equal(ean.code, dm.code);
  });

  it("reads a GS1 DataMatrix: GTIN, expiry, lot, serial", () => {
    assert.deepEqual(parseScan(`]d20104006381333931172712311012345${GS}21SN99`), {
      code: "04006381333931", kind: "gs1", gtin: "04006381333931", expiry: "2027-12-31", lot: "12345", serial: "SN99",
    });
  });

  it("reads the printed form with parentheses", () => {
    const scan = parseScan("(01)04006381333931(17)270600(10)L-7")!;
    assert.equal(scan.lot, "L-7");
    assert.equal(scan.expiry, "2027-06-30");
    assert.equal(scan.checkLot, undefined);
  });

  it("flags a lot read without any separator (the reader may have dropped them)", () => {
    const scan = parseScan("01040063813339311727123110ABC")!;
    assert.equal(scan.lot, "ABC");
    assert.equal(scan.checkLot, true);
  });

  it("keeps a code with a wrong check digit as an internal code", () => {
    assert.deepEqual(parseScan("4006381333932"), { code: "4006381333932", kind: "internal" });
  });

  it("keeps an internal label as read, trimmed", () => {
    assert.deepEqual(parseScan("  MC-7KQ2X9  \r\n"), { code: "MC-7KQ2X9", kind: "internal" });
  });

  it("refuses empty, too long or non-printable input", () => {
    assert.equal(parseScan("   "), null);
    assert.equal(parseScan("x".repeat(65)), null);
    assert.equal(parseScan("abcé"), null);
  });

  it("rejects an impossible expiry date but keeps the GTIN", () => {
    const bad = parseScan(`01040063813339311713133110X`);
    assert.equal(bad?.gtin, "04006381333931");
    assert.equal(bad?.expiry, undefined);
  });

  it("validates GTIN check digits", () => {
    assert.equal(gtinCheckDigitOk("96385074"), true);
    assert.equal(gtinCheckDigitOk("036000291452"), true);
    assert.equal(gtinCheckDigitOk("036000291453"), false);
  });

  it("shows control characters in a reader test", () => {
    assert.equal(describeRaw(`01${GS}10\r`), "01<GS>10<CR>");
  });
});

describe("code128", () => {
  it("has 106 distinct symbols of 11 modules each", () => {
    assert.equal(CODE128_PATTERNS.length, 106);
    assert.equal(new Set(CODE128_PATTERNS).size, 106);
    for (const p of CODE128_PATTERNS) assert.equal([...p].reduce((s, d) => s + Number(d), 0), 11, p);
  });

  it("computes the check symbol (reference example)", () => {
    // "PJJ123C" in subset B: Start B 104, check 54 (worked example of the standard's checksum rule).
    const values = code128Values("PJJ123C")!;
    assert.equal(values[0], 104);
    assert.equal(values[values.length - 1], (104 + 48 * 1 + 42 * 2 + 42 * 3 + 17 * 4 + 18 * 5 + 19 * 6 + 35 * 7) % 103);
  });

  it("refuses characters outside subset B", () => {
    assert.equal(code128Widths("é"), null);
    assert.equal(code128Widths(""), null);
  });

  it("starts with a bar and ends with the stop pattern", () => {
    const w = code128Widths("MC-1")!;
    assert.deepEqual(w.slice(-7), [2, 3, 3, 1, 1, 1, 2]);
    assert.equal(w.reduce((a, b) => a + b, 0), 11 * 6 + 13);
  });
});
