// Specialty forms (docs/adr/0012): what a template may contain and how a filled form is
// checked against it. Pure, unit-tested in specialty-forms.test.ts.

export type FormResult<T> = { ok: true; value: T } | { ok: false; error: string; field?: string };
const ok = <T>(value: T): FormResult<T> => ({ ok: true, value });
const fail = <T>(error: string, field?: string): FormResult<T> => ({ ok: false, error, ...(field ? { field } : {}) });

export const FIELD_TYPES = ["text", "long_text", "number", "date", "checkbox", "choice"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const MAX_FIELDS = 40;
export const MAX_OPTIONS = 30;
const MAX_LABEL = 120;
const MAX_OPTION = 80;
const MAX_UNIT = 20;
const MAX_TEXT = 255;
const MAX_LONG_TEXT = 4000;

export interface FormField {
  // Stable key of the field inside its template; the values of a filled form are keyed by it.
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  // number only
  unit?: string;
  min?: number;
  max?: number;
  // choice only
  options?: string[];
}

export type FormValue = string | number | boolean;
export type FormValues = Record<string, FormValue>;

const FIELD_ID_RE = /^f[0-9a-f]{1,12}$/;
const randomFieldId = () => `f${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const trimmed = (value: unknown, max: number): string | null => (typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null);
const optionalNumber = (value: unknown): number | undefined | "invalid" => {
  if (value === undefined || value === null || value === "") return undefined;
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : "invalid";
};

// The fields sent by the administrator. A field keeps its id only if the stored template
// already has it (`knownIds`); any other field gets a fresh random id. An id is therefore never
// given to a second field, even after the first one was removed: two filled forms that share a
// field id always mean the same field.
export function parseFields(raw: unknown, knownIds: ReadonlySet<string> = new Set(), newId: () => string = randomFieldId): FormResult<FormField[]> {
  if (!Array.isArray(raw) || raw.length === 0) return fail("fields_required");
  if (raw.length > MAX_FIELDS) return fail("too_many_fields");
  const kept = (entry: unknown): string | null => (isRecord(entry) && typeof entry.id === "string" && FIELD_ID_RE.test(entry.id) && knownIds.has(entry.id) ? entry.id : null);
  const used = new Set<string>();
  for (const entry of raw) {
    const id = kept(entry);
    if (id === null) continue;
    if (used.has(id)) return fail("duplicate_field");
    used.add(id);
  }
  const nextId = () => {
    let id = newId();
    while (used.has(id) || knownIds.has(id)) id = randomFieldId();
    used.add(id);
    return id;
  };
  const fields: FormField[] = [];
  const labels = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const at = String(index);
    if (!isRecord(entry)) return fail("invalid_field", at);
    const label = trimmed(entry.label, MAX_LABEL);
    if (!label) return fail("invalid_label", at);
    if (labels.has(label.toLowerCase())) return fail("duplicate_label", at);
    labels.add(label.toLowerCase());
    if (!(FIELD_TYPES as readonly unknown[]).includes(entry.type)) return fail("invalid_type", at);
    const type = entry.type as FieldType;
    const field: FormField = { id: kept(entry) ?? nextId(), label, type, required: entry.required === true };
    if (type === "number") {
      const min = optionalNumber(entry.min);
      const max = optionalNumber(entry.max);
      if (min === "invalid" || max === "invalid" || (min !== undefined && max !== undefined && min > max)) return fail("invalid_bounds", at);
      if (min !== undefined) field.min = min;
      if (max !== undefined) field.max = max;
      if (entry.unit !== undefined && entry.unit !== null && entry.unit !== "") {
        const unit = trimmed(entry.unit, MAX_UNIT);
        if (!unit) return fail("invalid_unit", at);
        field.unit = unit;
      }
    }
    if (type === "choice") {
      if (!Array.isArray(entry.options) || entry.options.length < 2 || entry.options.length > MAX_OPTIONS) return fail("invalid_options", at);
      const options = entry.options.map((option) => trimmed(option, MAX_OPTION));
      if (options.some((option) => option === null) || new Set(options.map((option) => option!.toLowerCase())).size !== options.length) return fail("invalid_options", at);
      field.options = options as string[];
    }
    fields.push(field);
  }
  return ok(fields);
}

export interface TemplateInput {
  name: string;
  departmentId: string | null;
  fields: FormField[];
  isActive: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The department's existence in the facility is checked by the route. `knownIds`: the field ids
// of the template being edited (none for a new template).
export function parseTemplate(body: unknown, knownIds: ReadonlySet<string> = new Set()): FormResult<TemplateInput> {
  if (!isRecord(body)) return fail("invalid_body");
  const name = trimmed(body.name, 120);
  if (!name || name.length < 2) return fail("invalid_name");
  const departmentId = body.departmentId === undefined || body.departmentId === null || body.departmentId === "" ? null : body.departmentId;
  if (departmentId !== null && (typeof departmentId !== "string" || !UUID_RE.test(departmentId))) return fail("invalid_department");
  const fields = parseFields(body.fields, knownIds);
  if (!fields.ok) return fields;
  return ok({ name, departmentId, fields: fields.value, isActive: body.isActive !== false });
}

// Fields as stored (template or filled form). Anything malformed is dropped rather than trusted.
export function storedFields(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is FormField => isRecord(f) && typeof f.id === "string" && typeof f.label === "string" && (FIELD_TYPES as readonly unknown[]).includes(f.type));
}

const isRealDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

// The values of a filled form, checked against the template's fields. Empty answers are left
// out; a required field must be answered (a required checkbox must be ticked); a key that is
// not a field of the template is refused.
export function parseValues(fields: readonly FormField[], raw: unknown): FormResult<FormValues> {
  if (!isRecord(raw)) return fail("invalid_values");
  const known = new Set(fields.map((field) => field.id));
  for (const key of Object.keys(raw)) if (!known.has(key)) return fail("unknown_field", key);
  const values: FormValues = {};
  for (const field of fields) {
    const value = raw[field.id];
    const empty = value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (field.type === "checkbox" && value === false);
    if (empty) {
      if (field.required) return fail("field_required", field.id);
      if (field.type === "checkbox" && value === false) values[field.id] = false;
      continue;
    }
    switch (field.type) {
      case "text":
      case "long_text": {
        const max = field.type === "text" ? MAX_TEXT : MAX_LONG_TEXT;
        if (typeof value !== "string" || value.trim().length > max) return fail("invalid_value", field.id);
        values[field.id] = value.trim();
        break;
      }
      case "number": {
        const n = typeof value === "string" ? Number(value.replace(",", ".")) : value;
        if (typeof n !== "number" || !Number.isFinite(n)) return fail("invalid_value", field.id);
        if ((field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) return fail("out_of_bounds", field.id);
        values[field.id] = n;
        break;
      }
      case "date":
        if (typeof value !== "string" || !isRealDate(value)) return fail("invalid_value", field.id);
        values[field.id] = value;
        break;
      case "checkbox":
        if (value !== true) return fail("invalid_value", field.id);
        values[field.id] = true;
        break;
      case "choice":
        if (typeof value !== "string" || !(field.options ?? []).includes(value)) return fail("invalid_value", field.id);
        values[field.id] = value;
        break;
    }
  }
  if (Object.keys(values).filter((key) => values[key] !== false).length === 0) return fail("empty_form");
  return ok(values);
}

// One answered field as text, for the screens and the printed record. `yes`/`no` are the labels
// of a checkbox.
export function displayValue(field: FormField, value: FormValue | undefined, yes: string, no: string): string | null {
  if (value === undefined) return null;
  if (field.type === "checkbox") return value === true ? yes : no;
  if (field.type === "number") return field.unit ? `${value} ${field.unit}` : String(value);
  if (field.type === "date" && typeof value === "string") return value.split("-").reverse().join("/");
  return String(value);
}

export function parseFormVoid(body: unknown): FormResult<{ reason: string }> {
  if (!isRecord(body)) return fail("invalid_body");
  const reason = trimmed(body.reason, 255);
  if (!reason || reason.length < 3) return fail("reason_required");
  return ok({ reason });
}
