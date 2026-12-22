// Validation of the accounting settings and of an export request. Pure, unit-tested in
// accounting-input.test.ts; the routes validate server-side with these.
import {
  ACCOUNTING_FORMATS,
  CSV_DATE_FORMATS,
  CSV_DECIMALS,
  CSV_SEPARATORS,
  SETTINGS_SUGGESTION,
  type AccountingFormatInput,
  type AccountingSettingsValues,
} from "@/lib/logistics/accounting-export";
import { fail, type Result } from "@/lib/logistics/purchasing-input";

const ACCOUNT = /^[0-9A-Za-z]{1,20}$/;
const JOURNAL = /^[0-9A-Za-z]{1,10}$/;

export const ACCOUNT_FIELDS = [
  "supplierAccount", "vatAccount", "expenseMedication", "expenseConsumable", "expenseReagent", "expenseSupply", "expenseDefault", "cashAccount", "bankAccount", "mobileAccount",
] as const;
export const JOURNAL_FIELDS = ["purchasesJournal", "cashJournal", "bankJournal", "mobileJournal"] as const;

const oneOf = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T | undefined =>
  value === undefined || value === null || value === "" ? fallback : allowed.find((a) => a === value);

// Every account and journal is required: the accountant confirms them all. The file conventions
// default to the suggestion when left out.
export function parseSettings(body: Record<string, unknown>): Result<AccountingSettingsValues> {
  const value = { ...SETTINGS_SUGGESTION } as Record<string, string>;
  for (const field of ACCOUNT_FIELDS) {
    const v = typeof body[field] === "string" ? (body[field] as string).trim() : "";
    if (!ACCOUNT.test(v)) return fail("invalid_account");
    value[field] = v;
  }
  for (const field of JOURNAL_FIELDS) {
    const v = typeof body[field] === "string" ? (body[field] as string).trim() : "";
    if (!JOURNAL.test(v)) return fail("invalid_journal");
    value[field] = v;
  }
  const csvSeparator = oneOf(CSV_SEPARATORS, body.csvSeparator, "semicolon");
  const csvDecimal = oneOf(CSV_DECIMALS, body.csvDecimal, "comma");
  const csvDateFormat = oneOf(CSV_DATE_FORMATS, body.csvDateFormat, "dmy");
  if (!csvSeparator || !csvDecimal || !csvDateFormat) return fail("invalid_csv_option");
  // A decimal comma cannot also be the column separator.
  if (csvSeparator === "comma" && csvDecimal === "comma") return fail("invalid_csv_option");
  return { ok: true, value: { ...(value as unknown as AccountingSettingsValues), csvSeparator, csvDecimal, csvDateFormat } };
}

export function parseExportRequest(body: Record<string, unknown>): Result<AccountingFormatInput> {
  const format = ACCOUNTING_FORMATS.find((f) => f === body.format);
  return format ? { ok: true, value: format } : fail("invalid_format");
}
