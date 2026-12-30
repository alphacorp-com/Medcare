import { test } from "node:test";
import assert from "node:assert/strict";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import { MANAGED_BY_LOGISTICS, needsSalePrice, pharmacyMovementKinds } from "./pharmacy-scope";

test("without Logistics the Pharmacy records every kind of movement", () => {
  assert.deepEqual([...pharmacyMovementKinds(false)], ["receipt", "loss", "transfer", "count"]);
});

test("with Logistics the Pharmacy only records losses", () => {
  assert.deepEqual([...pharmacyMovementKinds(true)], ["loss"]);
});

test("a prescribable article without a price must be completed; 0 is a price", () => {
  assert.equal(needsSalePrice({ unitPrice: null }), true);
  assert.equal(needsSalePrice({ unitPrice: null, articleType: null }), true);
  assert.equal(needsSalePrice({ unitPrice: null, articleType: "medication" }), true);
  assert.equal(needsSalePrice({ unitPrice: 0, articleType: "medication" }), false);
  assert.equal(needsSalePrice({ unitPrice: 250 }), false);
  for (const articleType of ["consumable", "reagent", "supply"]) assert.equal(needsSalePrice({ unitPrice: null, articleType }), false);
});

test("the refusal is translated", () => {
  for (const messages of [fr, en]) assert.ok(messages.stock.errors[MANAGED_BY_LOGISTICS]);
});
