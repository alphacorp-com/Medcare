import { test } from "node:test";
import assert from "node:assert/strict";
import { RMA3_MANUAL_SECTIONS } from "@/lib/rma3-manual/catalog";
import { AVAILABLE_RMA_TYPES, RMA_TYPES } from "./facility";
import { manualFormFor } from "./forms";

test("the form shown is the one of the RMA chosen for the month", () => {
  assert.deepEqual(manualFormFor({ rmaType: "rma3" }), { rmaType: "rma3", sections: RMA3_MANUAL_SECTIONS });
  assert.deepEqual(manualFormFor({ rmaType: "rma1" }), { rmaType: "rma1", sections: null });
  assert.deepEqual(manualFormFor({ rmaType: "rma2" }), { rmaType: "rma2", sections: null });
});

test("without a choice the RMA 3 form stays shown", () => {
  assert.deepEqual(manualFormFor(null), { rmaType: null, sections: RMA3_MANUAL_SECTIONS });
});

test("an RMA has a form exactly when MedCare declares it available", () => {
  for (const rmaType of RMA_TYPES) {
    assert.equal(manualFormFor({ rmaType }).sections !== null, AVAILABLE_RMA_TYPES.includes(rmaType), rmaType);
  }
});
