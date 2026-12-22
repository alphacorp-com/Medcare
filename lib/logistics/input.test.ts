import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseArticleType, parseDepotRole, parsePackaging, pickArticleFields, toStockUnits } from "./input";

describe("packaging", () => {
  it("accepts a named group of several stock units", () => {
    assert.deepEqual(parsePackaging({ name: " Boîte ", unitsPerPackage: "100" }), { ok: true, value: { name: "Boîte", unitsPerPackage: 100 } });
  });

  it("refuses a missing name and a size that is not a whole number from 2", () => {
    assert.deepEqual(parsePackaging({ name: " ", unitsPerPackage: 10 }), { ok: false, error: "invalid_name" });
    for (const unitsPerPackage of [0, 1, -5, 2.5, "abc", undefined, 2_000_000]) {
      assert.deepEqual(parsePackaging({ name: "Carton", unitsPerPackage }), { ok: false, error: "invalid_units_per_package" }, String(unitsPerPackage));
    }
  });

  it("converts packages into stock units", () => {
    assert.equal(toStockUnits(3, 100), 300);
  });
});

describe("depot role", () => {
  const ordinary = { isCentral: false, isTracked: true };

  it("keeps what is not sent", () => {
    assert.deepEqual(parseDepotRole({ isTracked: false }, ordinary), { ok: true, value: { isCentral: false, isTracked: false } });
  });

  it("makes a central store tracked", () => {
    assert.deepEqual(parseDepotRole({ isCentral: true }, { isCentral: false, isTracked: false }), { ok: true, value: { isCentral: true, isTracked: true } });
  });

  it("refuses an untracked central store and non-boolean values", () => {
    assert.deepEqual(parseDepotRole({ isCentral: true, isTracked: false }, ordinary), { ok: false, error: "central_depot_is_tracked" });
    assert.deepEqual(parseDepotRole({ isCentral: "yes" }, ordinary), { ok: false, error: "invalid_depot_role" });
  });
});

describe("article fields", () => {
  it("drops the stock, the sale price and the health fields", () => {
    const sent = { name: "Gant", threshold: 5, stock: 99, unitPrice: 10, vaccineAntigenCode: "BCG", rma3Category: "tracer", tenantId: "x" };
    assert.deepEqual(pickArticleFields(sent), { name: "Gant", threshold: 5 });
  });
});

describe("parseArticleType", () => {
  it("accepts the four kinds, null or empty to unclassify, and nothing for an absent field", () => {
    for (const type of ["medication", "consumable", "reagent", "supply"]) assert.equal(parseArticleType(type), type);
    assert.equal(parseArticleType(null), null);
    assert.equal(parseArticleType(""), null);
    assert.equal(parseArticleType(undefined), undefined);
  });

  it("refuses anything else, equipment included", () => {
    for (const value of ["equipment", "Medication", 3, true, {}]) assert.equal(parseArticleType(value), "invalid", String(value));
  });
});
