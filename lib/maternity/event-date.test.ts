import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEventDate } from "./input";

// Facility time: Africa/Douala, UTC+1 all year.
const at = (iso: string) => new Date(iso);

test("today's date is accepted in the morning, and never recorded in the future", () => {
  const now = at("2026-12-30T08:00:00Z"); // 09:00 in Douala
  assert.deepEqual(parseEventDate("2026-12-30", now), now);
});

test("in the afternoon and for past days the date stays at noon UTC", () => {
  assert.deepEqual(parseEventDate("2026-12-30", at("2026-12-30T15:00:00Z")), at("2026-12-30T12:00:00Z"));
  assert.deepEqual(parseEventDate("2026-12-29", at("2026-12-30T08:00:00Z")), at("2026-12-29T12:00:00Z"));
});

test("tomorrow is refused, at any hour", () => {
  for (const now of ["2026-12-30T00:30:00Z", "2026-12-30T08:00:00Z", "2026-12-30T22:59:00Z"]) {
    assert.equal(parseEventDate("2026-12-31", at(now)), "invalid", now);
  }
});

test("after midnight in Douala the new local day is accepted and keeps its date", () => {
  const now = at("2026-12-30T23:30:00Z"); // 00:30 on the 31st in Douala
  const parsed = parseEventDate("2026-12-31", now);
  assert.ok(parsed instanceof Date);
  assert.equal(parsed.toISOString().slice(0, 10), "2026-12-31");
  assert.equal(parseEventDate("2027-01-01", now), "invalid");
});

test("date-times, blanks and garbage behave as before", () => {
  const now = at("2026-12-30T08:00:00Z");
  assert.deepEqual(parseEventDate("2026-12-30T07:00:00Z", now), at("2026-12-30T07:00:00Z"));
  assert.equal(parseEventDate("2026-12-30T09:00:00Z", now), "invalid");
  assert.deepEqual(parseEventDate("2026-12-30T08:04:00Z", now), at("2026-12-30T08:04:00Z"));
  assert.equal(parseEventDate(undefined, now), now);
  assert.equal(parseEventDate("", now, null), null);
  assert.equal(parseEventDate(42, now), "invalid");
  assert.equal(parseEventDate("hier", now), "invalid");
});
