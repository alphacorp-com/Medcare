import { test } from "node:test";
import assert from "node:assert/strict";
import { auditResource } from "./audit-resource";

const id = "3f2b8c1e-9d4a-4e6b-8a57-0c1d2e3f4a5b";

test("a UUID stays in resourceId and the payload is untouched", () => {
  assert.deepEqual(auditResource(id, { a: 1 }), { resourceId: id, payload: { a: 1 } });
  assert.deepEqual(auditResource(id.toUpperCase(), undefined), { resourceId: id.toUpperCase(), payload: undefined });
});

test("no reference: nothing is added", () => {
  assert.deepEqual(auditResource(undefined, { a: 1 }), { resourceId: undefined, payload: { a: 1 } });
  assert.deepEqual(auditResource("", undefined), { resourceId: undefined, payload: undefined });
});

test("any other reference moves to the payload, without changing the caller's object", () => {
  for (const ref of ["202611", "document_templates", "medcare-backup.dump", `${id}-x`, `x${id}`]) {
    const payload = { period: "202611" };
    assert.deepEqual(auditResource(ref, payload), { resourceId: undefined, payload: { period: "202611", resourceRef: ref } });
    assert.deepEqual(payload, { period: "202611" });
  }
  assert.deepEqual(auditResource("202611", undefined), { resourceId: undefined, payload: { resourceRef: "202611" } });
});
