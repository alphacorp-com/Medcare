import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseApiKey } from "./api-keys-input";

const now = new Date("2026-12-22T10:00:00Z");

describe("parseApiKey", () => {
  it("accepts a name, with no expiry or a future one valid through the end of its day", () => {
    assert.deepEqual(parseApiKey({ name: " ERP " }, now), { ok: true, value: { name: "ERP", expiresAt: null } });
    assert.deepEqual(parseApiKey({ name: "ERP", expiresAt: "2027-01-31" }, now), { ok: true, value: { name: "ERP", expiresAt: new Date("2027-02-01T00:00:00Z") } });
    assert.ok(parseApiKey({ name: "ERP", expiresAt: "2026-12-22" }, now).ok);
  });

  it("refuses a missing or too long name", () => {
    for (const name of [undefined, "", "   ", 3, "x".repeat(101)]) assert.deepEqual(parseApiKey({ name }, now), { ok: false, error: "invalid_key_name" });
  });

  it("refuses a past, malformed or too distant expiry", () => {
    for (const expiresAt of ["2026-12-21", "31/12/2027", "2026-02-31", 5, "2032-01-01"]) assert.deepEqual(parseApiKey({ name: "x", expiresAt }, now), { ok: false, error: "invalid_expiry" }, String(expiresAt));
  });
});
