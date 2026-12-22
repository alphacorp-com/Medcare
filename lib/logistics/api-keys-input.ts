// Validation of the creation of an API key. Pure, unit-tested in api-keys-input.test.ts.
import { fail, type Result } from "@/lib/logistics/purchasing-input";
import { calendarDate } from "@/lib/stock/input";

const MAX_YEARS = 5;

export function parseApiKey(body: Record<string, unknown>, now = new Date()): Result<{ name: string; expiresAt: Date | null }> {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length === 0 || name.length > 100) return fail("invalid_key_name");
  const day = calendarDate(body.expiresAt);
  if (day === undefined) return fail("invalid_expiry");
  if (day === null) return { ok: true, value: { name, expiresAt: null } };
  // Valid through the end of that day, at most five years ahead, never in the past.
  const expiresAt = new Date(day.getTime() + 86_400_000);
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() + MAX_YEARS);
  if (expiresAt <= now || day > limit) return fail("invalid_expiry");
  return { ok: true, value: { name, expiresAt } };
}
