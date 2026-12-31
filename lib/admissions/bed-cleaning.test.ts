import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLEANED_BED_DATA, cleaningMinutes, vacatedBedData } from "./bed-cleaning";

describe("bed cleaning", () => {
  const now = new Date("2027-01-04T10:00:00.000Z");

  it("a vacated bed waits for cleaning and holds no stay", () => {
    assert.deepEqual(vacatedBedData(now), { status: "cleaning", currentStayId: null, cleaningSince: now });
  });

  it("a cleaned bed is available again and forgets when it was vacated", () => {
    assert.deepEqual(CLEANED_BED_DATA, { status: "available", cleaningSince: null });
  });

  it("counts whole minutes waited", () => {
    assert.equal(cleaningMinutes(new Date("2027-01-04T09:15:30.000Z"), now), 44);
    assert.equal(cleaningMinutes(now, now), 0);
  });

  it("has no duration without a start, or with a start in the future", () => {
    assert.equal(cleaningMinutes(null, now), null);
    assert.equal(cleaningMinutes(new Date("2027-01-04T10:05:00.000Z"), now), null);
  });
});
