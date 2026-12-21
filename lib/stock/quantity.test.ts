import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { plainQuantities, roundQuantity, toQuantity } from "./quantity";

describe("stock quantities", () => {
  it("converts a database decimal to a number", () => {
    assert.equal(toQuantity(new Prisma.Decimal("12.000")), 12);
    assert.equal(toQuantity(new Prisma.Decimal("-0.125")), -0.125);
  });

  it("does not let fractions drift", () => {
    assert.equal(roundQuantity(0.1 + 0.2), 0.3);
  });

  it("serialises the quantity columns as numbers and leaves prices alone", () => {
    const row = { id: "a", stock: new Prisma.Decimal(5), threshold: new Prisma.Decimal(2), unitPrice: new Prisma.Decimal("10.50") };
    assert.equal(JSON.stringify(plainQuantities(row)), '{"id":"a","stock":5,"threshold":2,"unitPrice":"10.5"}');
  });
});
