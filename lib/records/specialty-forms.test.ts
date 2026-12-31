import { test } from "node:test";
import assert from "node:assert/strict";
import { displayValue, MAX_FIELDS, parseFields, parseFormVoid, parseTemplate, parseValues, storedFields, type FormField } from "./specialty-forms";

const FIELDS: FormField[] = [
  { id: "f1", label: "Acuité visuelle OD", type: "text", required: true },
  { id: "f2", label: "Tension oculaire", type: "number", required: false, unit: "mmHg", min: 0, max: 80 },
  { id: "f3", label: "Date du dernier examen", type: "date", required: false },
  { id: "f4", label: "Port de lunettes", type: "checkbox", required: false },
  { id: "f5", label: "Œil dominant", type: "choice", required: false, options: ["Droit", "Gauche"] },
  { id: "f6", label: "Observations", type: "long_text", required: false },
];

const sequence = () => {
  let n = 0;
  return () => `f${(n += 1)}`;
};

test("a field keeps its id only if the template already has it; an id is never given twice", () => {
  const created = parseFields([{ label: "Poids", type: "number" }, { id: "f9", label: "Motif", type: "text", required: true }], new Set(), sequence());
  assert.ok(created.ok);
  // "f9" was sent by the browser for a new template: not trusted.
  assert.deepEqual(created.value.map((f) => [f.id, f.required]), [["f1", false], ["f2", true]]);
  // Editing a template that has f1 and f2: f1 was removed, f2 kept and moved, a field added.
  const edited = parseFields([{ label: "Taille", type: "number" }, { id: "f2", label: "Motif", type: "text" }], new Set(["f1", "f2"]), sequence());
  assert.ok(edited.ok);
  // The new field does not take "f1" (still known) nor "f2": the generator is asked again.
  assert.equal(edited.value[1].id, "f2");
  assert.notEqual(edited.value[0].id, "f1");
  assert.notEqual(edited.value[0].id, "f2");
  assert.match(edited.value[0].id, /^f[0-9a-f]{1,12}$/);
  // Without a generator, ids are random and distinct.
  const random = parseFields([{ label: "A", type: "text" }, { label: "B", type: "text" }, { id: "__proto__", label: "C", type: "text" }]);
  assert.ok(random.ok);
  assert.equal(new Set(random.value.map((f) => f.id)).size, 3);
  for (const field of random.value) assert.match(field.id, /^f[0-9a-f]{8}$/);
});

test("a template's fields are checked", () => {
  assert.deepEqual(parseFields([]), { ok: false, error: "fields_required" });
  assert.deepEqual(parseFields("x"), { ok: false, error: "fields_required" });
  assert.deepEqual(parseFields(Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({ label: `C${i}`, type: "text" }))), { ok: false, error: "too_many_fields" });
  assert.deepEqual(parseFields([{ label: " ", type: "text" }]), { ok: false, error: "invalid_label", field: "0" });
  assert.deepEqual(parseFields([{ label: "A", type: "text" }, { label: "a", type: "date" }]), { ok: false, error: "duplicate_label", field: "1" });
  assert.deepEqual(parseFields([{ id: "f1", label: "A", type: "text" }, { id: "f1", label: "B", type: "text" }], new Set(["f1"])), { ok: false, error: "duplicate_field" });
  assert.deepEqual(parseFields([{ label: "A", type: "file" }]), { ok: false, error: "invalid_type", field: "0" });
  assert.deepEqual(parseFields([{ label: "A", type: "number", min: 10, max: 5 }]), { ok: false, error: "invalid_bounds", field: "0" });
  assert.deepEqual(parseFields([{ label: "A", type: "number", min: "abc" }]), { ok: false, error: "invalid_bounds", field: "0" });
  for (const options of [undefined, ["Seul"], ["A", "a"], ["A", ""], ["A", 3]]) assert.deepEqual(parseFields([{ label: "A", type: "choice", options }]), { ok: false, error: "invalid_options", field: "0" });
  // Bounds, unit and options only exist on the types they belong to.
  const mixed = parseFields([{ label: "A", type: "text", min: 1, unit: "kg", options: ["x", "y"] }], new Set(), sequence());
  assert.ok(mixed.ok);
  assert.deepEqual(mixed.value[0], { id: "f1", label: "A", type: "text", required: false });
});

test("a template needs a name and valid fields; the department is optional", () => {
  assert.deepEqual(parseTemplate({ name: "x", fields: [{ label: "A", type: "text" }] }), { ok: false, error: "invalid_name" });
  assert.deepEqual(parseTemplate({ name: "Ophtalmologie", departmentId: "abc", fields: [{ label: "A", type: "text" }] }), { ok: false, error: "invalid_department" });
  assert.deepEqual(parseTemplate(null), { ok: false, error: "invalid_body" });
  const parsed = parseTemplate({ name: " Ophtalmologie ", departmentId: "", fields: [{ label: "A", type: "text" }], isActive: false });
  assert.ok(parsed.ok);
  assert.deepEqual([parsed.value.name, parsed.value.departmentId, parsed.value.isActive], ["Ophtalmologie", null, false]);
});

test("values are typed, bounded and limited to the template's fields", () => {
  const parsed = parseValues(FIELDS, { f1: " 8/10 ", f2: "16,5", f3: "2026-12-01", f4: true, f5: "Gauche", f6: "" });
  assert.deepEqual(parsed, { ok: true, value: { f1: "8/10", f2: 16.5, f3: "2026-12-01", f4: true, f5: "Gauche" } });
  assert.deepEqual(parseValues(FIELDS, { f2: 12 }), { ok: false, error: "field_required", field: "f1" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f2: 81 }), { ok: false, error: "out_of_bounds", field: "f2" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f2: "douze" }), { ok: false, error: "invalid_value", field: "f2" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f3: "2026-02-30" }), { ok: false, error: "invalid_value", field: "f3" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f4: "oui" }), { ok: false, error: "invalid_value", field: "f4" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f5: "Les deux" }), { ok: false, error: "invalid_value", field: "f5" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x".repeat(256) }), { ok: false, error: "invalid_value", field: "f1" });
  assert.deepEqual(parseValues(FIELDS, { f1: 12 }), { ok: false, error: "invalid_value", field: "f1" });
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f9: "intrus" }), { ok: false, error: "unknown_field", field: "f9" });
  assert.deepEqual(parseValues(FIELDS, []), { ok: false, error: "invalid_values" });
});

test("an unticked box is kept as 'no'; a required box must be ticked; an empty form is refused", () => {
  assert.deepEqual(parseValues(FIELDS, { f1: "x", f4: false }), { ok: true, value: { f1: "x", f4: false } });
  const consent: FormField[] = [{ id: "f1", label: "Consentement recueilli", type: "checkbox", required: true }];
  assert.deepEqual(parseValues(consent, { f1: false }), { ok: false, error: "field_required", field: "f1" });
  assert.deepEqual(parseValues(consent, { f1: true }), { ok: true, value: { f1: true } });
  const optional: FormField[] = [{ id: "f1", label: "Note", type: "text", required: false }, { id: "f2", label: "Vu", type: "checkbox", required: false }];
  assert.deepEqual(parseValues(optional, { f1: " ", f2: false }), { ok: false, error: "empty_form" });
});

test("values are shown as text; stored fields that are malformed are dropped", () => {
  assert.equal(displayValue(FIELDS[1], 16.5, "Oui", "Non"), "16.5 mmHg");
  assert.equal(displayValue(FIELDS[2], "2026-12-01", "Oui", "Non"), "01/12/2026");
  assert.deepEqual([displayValue(FIELDS[3], true, "Oui", "Non"), displayValue(FIELDS[3], false, "Oui", "Non")], ["Oui", "Non"]);
  assert.equal(displayValue(FIELDS[0], undefined, "Oui", "Non"), null);
  assert.deepEqual(storedFields([FIELDS[0], null, { id: "f2" }, { id: "f3", label: "X", type: "file" }, "x"]), [FIELDS[0]]);
  assert.deepEqual(storedFields("nope"), []);
});

test("voiding needs a reason", () => {
  assert.deepEqual(parseFormVoid({ reason: "ab" }), { ok: false, error: "reason_required" });
  assert.deepEqual(parseFormVoid({ reason: " Mauvais patient " }), { ok: true, value: { reason: "Mauvais patient" } });
});
