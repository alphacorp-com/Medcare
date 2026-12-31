import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseDirectSale, saleArticleError, saleTotal, type SaleArticle } from "@/lib/pharmacy/direct-sale";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const PATIENT = "33333333-3333-4333-8333-333333333333";
const sale = (overrides: Record<string, unknown> = {}) => ({ basis: "no_prescription", lines: [{ inventoryId: A, quantity: 2 }], ...overrides });

describe("parseDirectSale", () => {
  it("accepts an anonymous sale without a prescription", () => {
    assert.deepEqual(parseDirectSale(sale()), {
      ok: true,
      value: { patientId: null, basis: "no_prescription", externalPrescriber: null, lines: [{ inventoryId: A, quantity: 2 }] },
    });
  });

  it("accepts a sale to a patient on an outside prescription", () => {
    const result = parseDirectSale(sale({ patientId: PATIENT, basis: "external_prescription", externalPrescriber: "  Dr  Ngono " }));
    assert.deepEqual(result, {
      ok: true,
      value: { patientId: PATIENT, basis: "external_prescription", externalPrescriber: "Dr Ngono", lines: [{ inventoryId: A, quantity: 2 }] },
    });
  });

  it("treats an empty patient as an anonymous customer, and refuses a malformed one", () => {
    for (const patientId of [undefined, null, ""]) assert.equal(parseDirectSale(sale({ patientId })).ok, true);
    for (const patientId of ["abc", 12, {}, `${PATIENT}' OR 1=1`]) {
      assert.deepEqual(parseDirectSale(sale({ patientId })), { ok: false, error: "invalid_patient" }, JSON.stringify(patientId));
    }
  });

  it("requires a known basis", () => {
    for (const basis of [undefined, "", "free", 1]) assert.deepEqual(parseDirectSale(sale({ basis })), { ok: false, error: "invalid_basis" });
  });

  it("requires the outside prescriber's name with an outside prescription", () => {
    for (const externalPrescriber of [undefined, "", "   ", 3]) {
      assert.deepEqual(parseDirectSale(sale({ basis: "external_prescription", externalPrescriber })), { ok: false, error: "external_prescriber_required" });
    }
    assert.deepEqual(parseDirectSale(sale({ basis: "external_prescription", externalPrescriber: "a".repeat(151) })), { ok: false, error: "external_prescriber_too_long" });
  });

  it("drops a prescriber name sent with a sale without prescription", () => {
    const result = parseDirectSale(sale({ externalPrescriber: "Dr Ngono" }));
    assert.equal(result.ok && result.value.externalPrescriber, null);
  });

  it("requires between 1 and 30 lines", () => {
    assert.deepEqual(parseDirectSale(sale({ lines: [] })), { ok: false, error: "no_lines" });
    assert.deepEqual(parseDirectSale(sale({ lines: "x" })), { ok: false, error: "no_lines" });
    const many = Array.from({ length: 31 }, (_, i) => ({ inventoryId: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`, quantity: 1 }));
    assert.deepEqual(parseDirectSale(sale({ lines: many })), { ok: false, error: "too_many_lines" });
    assert.equal(parseDirectSale(sale({ lines: many.slice(0, 30) })).ok, true);
  });

  it("refuses a line without a valid article", () => {
    for (const line of [null, "x", {}, { inventoryId: "abc", quantity: 1 }, { inventoryId: 4, quantity: 1 }]) {
      assert.deepEqual(parseDirectSale(sale({ lines: [line] })), { ok: false, error: "invalid_line", index: 0 });
    }
  });

  it("accepts whole quantities from 1 to 100 000 only", () => {
    for (const quantity of [0, -1, 1.5, "2", null, undefined, 100_001, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.deepEqual(parseDirectSale(sale({ lines: [{ inventoryId: A, quantity }] })), { ok: false, error: "invalid_quantity", index: 0 }, String(quantity));
    }
    assert.equal(parseDirectSale(sale({ lines: [{ inventoryId: A, quantity: 100_000 }] })).ok, true);
  });

  it("refuses the same article twice, whatever the letter case", () => {
    const lines = [{ inventoryId: A, quantity: 1 }, { inventoryId: B, quantity: 1 }, { inventoryId: A.toUpperCase(), quantity: 3 }];
    assert.deepEqual(parseDirectSale(sale({ lines })), { ok: false, error: "duplicate_article", index: 2 });
  });

  it("refuses what is not an object", () => {
    for (const body of [null, undefined, "x", 3, []]) assert.deepEqual(parseDirectSale(body), { ok: false, error: "invalid_body" });
  });
});

describe("saleArticleError", () => {
  const article = (overrides: Partial<SaleArticle> = {}): SaleArticle => ({ id: A, name: "Paracétamol 500 mg", isActive: true, unitPrice: 50, articleType: "medication", vaccineAntigenCode: null, ...overrides });

  it("lets a priced, stocked medicine or consumable be sold", () => {
    assert.equal(saleArticleError(article(), 2, 2), null);
    assert.equal(saleArticleError(article({ articleType: "consumable" }), 1, 5), null);
    assert.equal(saleArticleError(article({ articleType: null }), 1, 5), null);
  });

  it("refuses an unknown or deactivated article", () => {
    assert.equal(saleArticleError(undefined, 1, 5), "article_not_found");
    assert.equal(saleArticleError(article({ isActive: false }), 1, 5), "article_not_found");
  });

  it("refuses a vaccine, a reagent and a general supply", () => {
    assert.equal(saleArticleError(article({ vaccineAntigenCode: "BCG" }), 1, 5), "article_not_sellable");
    assert.equal(saleArticleError(article({ articleType: "reagent" }), 1, 5), "article_not_sellable");
    assert.equal(saleArticleError(article({ articleType: "supply" }), 1, 5), "article_not_sellable");
  });

  it("refuses an article without a sale price, or priced 0", () => {
    assert.equal(saleArticleError(article({ unitPrice: null }), 1, 5), "price_missing");
    assert.equal(saleArticleError(article({ unitPrice: 0 }), 1, 5), "price_missing");
  });

  it("refuses more than the dispensable stock", () => {
    assert.equal(saleArticleError(article(), 3, 2), "insufficient_stock");
    assert.equal(saleArticleError(article(), 1, 0), "insufficient_stock");
  });
});

describe("saleTotal", () => {
  it("adds up quantity × price without rounding drift", () => {
    assert.equal(saleTotal([{ quantity: 3, unitPrice: 33.35 }]), 100.05);
    assert.equal(saleTotal([{ quantity: 2, unitPrice: 50 }, { quantity: 1, unitPrice: 1250 }]), 1350);
    assert.equal(saleTotal([]), 0);
  });
});
