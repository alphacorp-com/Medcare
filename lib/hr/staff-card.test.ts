import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCardScan } from "@/lib/patients/card";
import { parseStaffCardScan, staffCardPayload } from "./staff-card";

const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

test("the card holds the prefix and the staff identifier, nothing else", () => {
  assert.equal(staffCardPayload(ID), `MEDCARE:S:${ID}`);
  assert.equal(staffCardPayload(ID.toUpperCase()), `MEDCARE:S:${ID}`);
  assert.equal(staffCardPayload("12"), null);
  assert.equal(staffCardPayload(`${ID}' OR 1=1`), null);
});

test("a scan is read back, whatever the case a reader types it in", () => {
  assert.equal(parseStaffCardScan(`MEDCARE:S:${ID}`), ID);
  assert.equal(parseStaffCardScan(`  medcare:s:${ID.toUpperCase()}\n`), ID);
});

test("anything that is not a staff card is refused", () => {
  assert.equal(parseStaffCardScan(ID), null); // no prefix
  assert.equal(parseStaffCardScan("MEDCARE:P:100000012"), null); // a patient card
  assert.equal(parseStaffCardScan(`MEDCARE:S:${ID}/../x`), null);
  assert.equal(parseStaffCardScan("https://example.com"), null);
  assert.equal(parseStaffCardScan(null), null);
  assert.equal(parseStaffCardScan(42), null);
});

test("the patient reader refuses a staff card", () => {
  assert.equal(parseCardScan(`MEDCARE:S:${ID}`), null);
});
