import { test } from "node:test";
import assert from "node:assert/strict";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import {
  FACILITY_CATEGORIES,
  RMA_TYPES,
  assignmentFor,
  monthOf,
  parseRmaInput,
  proposedRmaType,
  rmaBlock,
  validatedMonthsChanged,
  type RmaAssignment,
  type RmaType,
} from "./facility";

const choice = (rmaType: RmaType, effectiveFrom: string, createdAt = "2026-01-01T00:00:00Z"): RmaAssignment => ({ category: "other", rmaType, effectiveFrom, createdAt: new Date(createdAt) });
const now = new Date("2026-12-30T10:00:00Z");

test("the proposed form follows the MINSANTE guide", () => {
  assert.deepEqual(
    FACILITY_CATEGORIES.map((c) => [c, proposedRmaType(c)]),
    [["general_hospital", "rma1"], ["central_hospital", "rma1"], ["regional_hospital", "rma1"], ["district_hospital", "rma2"], ["cma", "rma2"], ["csi", "rma3"], ["other", null]]
  );
});

test("a month takes the latest choice in force, whatever the order of the lines", () => {
  const lines = [choice("rma2", "202606"), choice("rma3", "202601")];
  for (const list of [lines, [...lines].reverse()]) {
    assert.equal(assignmentFor(list, "202512"), null);
    assert.equal(assignmentFor(list, "202605")?.rmaType, "rma3");
    assert.equal(assignmentFor(list, "202606")?.rmaType, "rma2");
    assert.equal(assignmentFor(list, "202701")?.rmaType, "rma2");
  }
});

test("a correction for the same month replaces the earlier choice", () => {
  const lines = [choice("rma1", "202601", "2026-01-02T00:00:00Z"), choice("rma3", "202601", "2026-01-01T00:00:00Z")];
  assert.equal(assignmentFor(lines, "202601")?.rmaType, "rma1");
  assert.equal(assignmentFor([...lines].reverse(), "202601")?.rmaType, "rma1");
});

test("only the RMA 3 may be sent; no choice blocks too", () => {
  assert.equal(rmaBlock(null), "rma_type_not_configured");
  assert.equal(rmaBlock({ rmaType: "rma1" }), "rma_type_not_available");
  assert.equal(rmaBlock({ rmaType: "rma2" }), "rma_type_not_available");
  assert.equal(rmaBlock({ rmaType: "rma3" }), null);
});

test("a choice may not change the form of a validated month", () => {
  const existing = [choice("rma3", "202601")];
  const next = choice("rma2", "202606", "2026-07-01T00:00:00Z");
  assert.deepEqual(validatedMonthsChanged(existing, next, ["202607", "202605", "202606"]), ["202606", "202607"]);
  assert.deepEqual(validatedMonthsChanged(existing, next, ["202605"]), []);
  assert.deepEqual(validatedMonthsChanged(existing, choice("rma3", "202606", "2026-07-01T00:00:00Z"), ["202607"]), []);
});

test("the first choice may cover validated months, and a later choice limits its reach", () => {
  assert.deepEqual(validatedMonthsChanged([], choice("rma3", "202601"), ["202602"]), []);
  // 202607 already follows the later choice: inserting an earlier one does not touch it.
  assert.deepEqual(validatedMonthsChanged([choice("rma3", "202601"), choice("rma2", "202607")], choice("rma1", "202604", "2026-08-01T00:00:00Z"), ["202605", "202607"]), ["202605"]);
});

test("months are computed across years", () => {
  assert.equal(monthOf(new Date("2026-01-31T00:00:00Z"), -1), "202512");
  assert.equal(monthOf(now, 12), "202712");
});

test("input: valid, invalid and out of range", () => {
  const valid = { category: "cma", rmaType: "rma2", effectiveFrom: "202612" };
  assert.deepEqual(parseRmaInput({ ...valid, tenantId: "x" }, now), { ok: true, value: valid });
  const error = (body: unknown) => { const r = parseRmaInput(body, now); return r.ok ? null : r.error; };
  assert.equal(error(null), "invalid_body");
  assert.equal(error({ ...valid, category: "toString" }), "invalid_category");
  assert.equal(error({ ...valid, rmaType: "" }), "invalid_rma_type");
  for (const effectiveFrom of ["202613", "2026-12", "199912", "202801", 202612]) assert.equal(error({ ...valid, effectiveFrom }), "invalid_effective_from");
  assert.equal(error({ ...valid, effectiveFrom: "202712" }), null);
});

test("every category, form and refusal is translated", () => {
  for (const messages of [fr, en]) {
    const { categories, types, block } = messages.settings.rma;
    assert.deepEqual(Object.keys(categories), [...FACILITY_CATEGORIES]);
    assert.deepEqual(Object.keys(types), [...RMA_TYPES]);
    for (const code of ["rma_type_not_configured", "rma_type_not_available"] as const) {
      assert.ok(block[code]);
      assert.ok(messages.settings.dhis2.rma3.errors[code]);
    }
  }
});
