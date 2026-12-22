// Validation of the equipment registry form. Pure, unit-tested in equipment-input.test.ts; the
// routes validate server-side with it.
import { EQUIPMENT_STATUSES, EQUIPMENT_TYPES } from "@/lib/programs/input";
import { fail, type Result } from "@/lib/logistics/purchasing-input";
import { calendarDate, text, uuid } from "@/lib/stock/input";
import { round2 } from "@/lib/logistics/purchasing-math";

const MAX_COST = 1e11;

// Every field optional on an update; on a creation the code and the label are required.
export interface EquipmentInput {
  code?: string;
  label?: string;
  type?: (typeof EQUIPMENT_TYPES)[number];
  status?: (typeof EQUIPMENT_STATUSES)[number];
  serialNumber?: string | null;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  acquiredAt?: Date | null;
  acquisitionCost?: number | null;
  supplierId?: string | null;
  warrantyUntil?: Date | null;
  storageLocationId?: string | null;
  notes?: string | null;
}

const TEXT_FIELDS = [["serialNumber", 80], ["category", 60], ["brand", 80], ["model", 80], ["notes", 2000]] as const;

export function parseEquipment(body: Record<string, unknown>, { partial }: { partial: boolean }): Result<EquipmentInput> {
  const present = (key: string) => body[key] !== undefined;
  const value: EquipmentInput = {};

  if (!partial || present("code")) {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(code)) return fail("invalid_code");
    value.code = code.toUpperCase();
  }
  if (!partial || present("label")) {
    const label = typeof body.label === "string" ? body.label.trim() : "";
    if (label.length === 0 || label.length > 150) return fail("invalid_label");
    value.label = label;
  }
  if (present("type")) {
    const type = EQUIPMENT_TYPES.find((t) => t === body.type);
    if (!type) return fail("invalid_type");
    value.type = type;
  } else if (!partial) value.type = "other";
  if (present("status")) {
    const status = EQUIPMENT_STATUSES.find((s) => s === body.status);
    if (!status) return fail("invalid_status");
    value.status = status;
  }
  for (const [field, max] of TEXT_FIELDS) {
    if (!present(field)) continue;
    const parsed = text(body[field], max);
    if (parsed === undefined) return fail("invalid_text");
    value[field] = parsed;
  }
  for (const field of ["acquiredAt", "warrantyUntil"] as const) {
    if (!present(field)) continue;
    const date = calendarDate(body[field]);
    if (date === undefined) return fail("invalid_date");
    value[field] = date;
  }
  if (present("acquisitionCost")) {
    const raw = body.acquisitionCost;
    if (raw === null || raw === "") value.acquisitionCost = null;
    else {
      const n = typeof raw === "string" ? Number(raw) : raw;
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > MAX_COST) return fail("invalid_cost");
      value.acquisitionCost = round2(n);
    }
  }
  for (const [field, error] of [["supplierId", "invalid_supplier"], ["storageLocationId", "invalid_location"]] as const) {
    if (!present(field)) continue;
    if (body[field] === null || body[field] === "") value[field] = null;
    else {
      const id = uuid(body[field]);
      if (!id) return fail(error);
      value[field] = id;
    }
  }
  return { ok: true, value };
}
