// Accounting entries of the supplier invoices and payments, and the files that carry them
// (docs/adr/0003). Pure: no database, unit-tested in accounting-export.test.ts. Amounts are
// handled in cents so no sum drifts.
import { invoiceLineTotal } from "@/lib/logistics/finance-math";

export const ACCOUNTING_FORMATS = ["generic", "sage100", "odoo"] as const;
export type AccountingFormatInput = (typeof ACCOUNTING_FORMATS)[number];
export const CSV_SEPARATORS = ["semicolon", "comma", "tab"] as const;
export const CSV_DECIMALS = ["comma", "point"] as const;
export const CSV_DATE_FORMATS = ["iso", "dmy", "dmy_compact"] as const;

export interface AccountingSettingsValues {
  supplierAccount: string;
  vatAccount: string;
  expenseMedication: string;
  expenseConsumable: string;
  expenseReagent: string;
  expenseSupply: string;
  expenseDefault: string;
  cashAccount: string;
  bankAccount: string;
  mobileAccount: string;
  purchasesJournal: string;
  cashJournal: string;
  bankJournal: string;
  mobileJournal: string;
  csvSeparator: (typeof CSV_SEPARATORS)[number];
  csvDecimal: (typeof CSV_DECIMALS)[number];
  csvDateFormat: (typeof CSV_DATE_FORMATS)[number];
}

// Usual SYSCOHADA accounts, only a starting point: nothing is exported until the accountant has
// reviewed and saved the settings.
export const SETTINGS_SUGGESTION: AccountingSettingsValues = {
  supplierAccount: "4011",
  vatAccount: "4452",
  expenseMedication: "6011",
  expenseConsumable: "6041",
  expenseReagent: "6041",
  expenseSupply: "6046",
  expenseDefault: "6041",
  cashAccount: "571",
  bankAccount: "521",
  mobileAccount: "5212",
  purchasesJournal: "HA",
  cashJournal: "CA",
  bankJournal: "BQ",
  mobileJournal: "MM",
  csvSeparator: "semicolon",
  csvDecimal: "comma",
  csvDateFormat: "dmy",
};

export interface ExportSupplier {
  code: string;
  name: string;
}

export interface InvoiceToExport {
  number: string;
  supplierRef: string;
  invoiceDate: Date;
  dueDate: Date | null;
  taxAmount: number;
  total: number;
  supplier: ExportSupplier;
  lines: { quantity: number; unitPrice: number; articleType: string | null }[];
}

export interface PaymentToExport {
  number: string;
  paidAt: Date;
  amount: number;
  method: "cash" | "bank_transfer" | "cheque" | "mobile_money";
  invoiceNumber: string;
  supplier: ExportSupplier;
}

// One line of an entry; debit and credit in cents, one of them zero.
export interface EntryLine {
  journal: string;
  date: Date;
  piece: string;
  account: string;
  third: ExportSupplier | null;
  label: string;
  debit: number;
  credit: number;
  dueDate: Date | null;
}

export class UnbalancedEntryError extends Error {
  constructor(readonly piece: string) {
    super(`unbalanced entry ${piece}`);
  }
}

const toCents = (amount: number) => Math.round(amount * 100);
const cut = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);

export function expenseAccount(articleType: string | null, settings: AccountingSettingsValues): string {
  switch (articleType) {
    case "medication": return settings.expenseMedication;
    case "consumable": return settings.expenseConsumable;
    case "reagent": return settings.expenseReagent;
    case "supply": return settings.expenseSupply;
    default: return settings.expenseDefault;
  }
}

// Purchase entry: expense accounts (one line per account, by article type) and the tax on the
// debit side, the supplier on the credit side. Refuses an entry that does not balance rather than
// handing the accountant one that would be rejected.
export function invoiceEntry(invoice: InvoiceToExport, settings: AccountingSettingsValues): EntryLine[] {
  const base = { journal: settings.purchasesJournal, date: invoice.invoiceDate, piece: invoice.number };
  const label = cut(`Facture ${invoice.supplierRef} ${invoice.supplier.name}`, 100);
  const byAccount = new Map<string, number>();
  for (const line of invoice.lines) {
    const account = expenseAccount(line.articleType, settings);
    byAccount.set(account, (byAccount.get(account) ?? 0) + toCents(invoiceLineTotal(line)));
  }
  const debits: EntryLine[] = [...byAccount].map(([account, debit]) => ({ ...base, account, third: null, label, debit, credit: 0, dueDate: null }));
  const tax = toCents(invoice.taxAmount);
  if (tax > 0) debits.push({ ...base, account: settings.vatAccount, third: null, label, debit: tax, credit: 0, dueDate: null });
  const total = toCents(invoice.total);
  if (debits.reduce((sum, l) => sum + l.debit, 0) !== total) throw new UnbalancedEntryError(invoice.number);
  return [...debits, { ...base, account: settings.supplierAccount, third: invoice.supplier, label, debit: 0, credit: total, dueDate: invoice.dueDate }];
}

// Payment entry: the supplier is debited, cash, bank or mobile money credited (a cheque goes
// through the bank).
export function paymentEntry(payment: PaymentToExport, settings: AccountingSettingsValues): EntryLine[] {
  const treasury =
    payment.method === "cash" ? { account: settings.cashAccount, journal: settings.cashJournal }
    : payment.method === "mobile_money" ? { account: settings.mobileAccount, journal: settings.mobileJournal }
    : { account: settings.bankAccount, journal: settings.bankJournal };
  const base = { journal: treasury.journal, date: payment.paidAt, piece: payment.number, label: cut(`Règlement ${payment.invoiceNumber} ${payment.supplier.name}`, 100), dueDate: null };
  const cents = toCents(payment.amount);
  return [
    { ...base, account: settings.supplierAccount, third: payment.supplier, debit: cents, credit: 0 },
    { ...base, account: treasury.account, third: null, debit: 0, credit: cents },
  ];
}

// ── Files ───────────────────────────────────────────────────────────────────

interface Conventions {
  separator: string;
  decimal: string;
  dateFormat: (typeof CSV_DATE_FORMATS)[number];
}

const SEPARATORS = { semicolon: ";", comma: ",", tab: "\t" } as const;

// Generic: the facility's own conventions. Sage 100 and Odoo: the layout their import expects.
// Sage 100's import lets the user map columns, so its file keeps the generic columns.
export function conventions(format: AccountingFormatInput, settings: AccountingSettingsValues): Conventions {
  if (format === "sage100") return { separator: ";", decimal: ",", dateFormat: "dmy_compact" };
  if (format === "odoo") return { separator: ",", decimal: ".", dateFormat: "iso" };
  return { separator: SEPARATORS[settings.csvSeparator], decimal: settings.csvDecimal === "comma" ? "," : ".", dateFormat: settings.csvDateFormat };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function formatDate(date: Date, layout: Conventions["dateFormat"]): string {
  const [y, m, d] = [date.getUTCFullYear(), pad(date.getUTCMonth() + 1), pad(date.getUTCDate())];
  if (layout === "iso") return `${y}-${m}-${d}`;
  return layout === "dmy" ? `${d}/${m}/${y}` : `${d}${m}${String(y).slice(2)}`;
}

export const formatAmount = (cents: number, decimal: string): string => `${Math.trunc(cents / 100)}${decimal}${pad(cents % 100)}`;

// A text cell: no line breaks, and no leading character a spreadsheet would run as a formula
// (supplier names and references are typed by users).
export function textCell(value: string, separator: string): string {
  let text = value.replace(/[\r\n\t]+/g, " ").trim();
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return text.includes(separator) || text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text;
}

const HEADERS = {
  generic: ["Journal", "Date", "Pièce", "Compte", "Tiers", "Libellé", "Débit", "Crédit", "Échéance"],
  sage100: ["Journal", "Date", "Pièce", "Compte", "Tiers", "Libellé", "Débit", "Crédit", "Échéance"],
  odoo: ["Journal", "Date", "Reference", "Journal Items/Account", "Journal Items/Partner", "Journal Items/Label", "Journal Items/Debit", "Journal Items/Credit"],
} as const;

// Lines of one piece stay together, in the order given. Odoo wants the piece's own fields only on
// its first line.
export function renderFile(format: AccountingFormatInput, entries: EntryLine[], settings: AccountingSettingsValues): string {
  const c = conventions(format, settings);
  const cell = (v: string) => textCell(v, c.separator);
  const rows: string[][] = [[...HEADERS[format]].map(String)];
  let previous = "";
  for (const line of entries) {
    const first = line.piece !== previous;
    previous = line.piece;
    const common = [
      format === "odoo" && !first ? "" : line.journal,
      format === "odoo" && !first ? "" : formatDate(line.date, c.dateFormat),
      format === "odoo" && !first ? "" : line.piece,
      line.account,
      format === "odoo" ? (line.third?.name ?? "") : (line.third?.code ?? ""),
      line.label,
      formatAmount(line.debit, c.decimal),
      formatAmount(line.credit, c.decimal),
    ];
    rows.push(format === "odoo" ? common : [...common, line.dueDate ? formatDate(line.dueDate, c.dateFormat) : ""]);
  }
  return rows.map((row) => row.map(cell).join(c.separator)).join("\r\n") + "\r\n";
}

export const exportFilename = (number: string, format: AccountingFormatInput) => `ecritures-${number}-${format}.csv`;
