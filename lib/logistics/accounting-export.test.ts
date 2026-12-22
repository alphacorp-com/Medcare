import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SETTINGS_SUGGESTION as S,
  UnbalancedEntryError,
  formatAmount,
  formatDate,
  invoiceEntry,
  paymentEntry,
  renderFile,
  textCell,
  type InvoiceToExport,
} from "./accounting-export";

const supplier = { code: "F001", name: "Pharma Plus" };
const invoice: InvoiceToExport = {
  number: "FF-2026-0001",
  supplierRef: "A-77",
  invoiceDate: new Date("2026-12-10"),
  dueDate: new Date("2027-01-09"),
  taxAmount: 1_900,
  total: 11_900,
  supplier,
  lines: [
    { quantity: 10, unitPrice: 600, articleType: "medication" },
    { quantity: 5, unitPrice: 800, articleType: null },
  ],
};

describe("invoiceEntry", () => {
  it("debits one expense line per account and the tax, credits the supplier for the total", () => {
    const e = invoiceEntry(invoice, S);
    assert.deepEqual(e.map((l) => [l.account, l.debit, l.credit]), [["6011", 600_000, 0], ["6041", 400_000, 0], ["4452", 190_000, 0], ["4011", 0, 1_190_000]]);
    assert.equal(e[3].third?.code, "F001");
    assert.equal(e[3].dueDate?.toISOString().slice(0, 10), "2027-01-09");
    assert.equal(e.reduce((s, l) => s + l.debit - l.credit, 0), 0);
  });

  it("groups lines of the same account and leaves out a zero tax", () => {
    const e = invoiceEntry({ ...invoice, taxAmount: 0, total: 10_000, lines: [{ quantity: 1, unitPrice: 4_000, articleType: "reagent" }, { quantity: 2, unitPrice: 3_000, articleType: "consumable" }] }, S);
    assert.deepEqual(e.map((l) => [l.account, l.debit, l.credit]), [["6041", 1_000_000, 0], ["4011", 0, 1_000_000]]);
  });

  it("refuses an entry that does not balance", () => {
    assert.throws(() => invoiceEntry({ ...invoice, total: 12_000 }, S), UnbalancedEntryError);
  });
});

describe("paymentEntry", () => {
  const base = { number: "PA-2026-0001", paidAt: new Date("2026-12-20"), amount: 5_000.5, invoiceNumber: "FF-2026-0001", supplier };
  it("debits the supplier and credits the treasury account of the method", () => {
    assert.deepEqual(paymentEntry({ ...base, method: "cash" }, S).map((l) => [l.journal, l.account, l.debit, l.credit]), [["CA", "4011", 500_050, 0], ["CA", "571", 0, 500_050]]);
    assert.equal(paymentEntry({ ...base, method: "cheque" }, S)[1].account, "521");
    assert.equal(paymentEntry({ ...base, method: "bank_transfer" }, S)[1].journal, "BQ");
    assert.equal(paymentEntry({ ...base, method: "mobile_money" }, S)[1].account, "5212");
  });
});

describe("file formatting", () => {
  it("formats dates and amounts", () => {
    const d = new Date("2026-03-05");
    assert.equal(formatDate(d, "iso"), "2026-03-05");
    assert.equal(formatDate(d, "dmy"), "05/03/2026");
    assert.equal(formatDate(d, "dmy_compact"), "050326");
    assert.equal(formatAmount(1_190_005, ","), "11900,05");
    assert.equal(formatAmount(7, "."), "0.07");
  });

  it("neutralises formulas, line breaks and separators in text", () => {
    assert.equal(textCell("=SUM(A1)", ";"), "'=SUM(A1)");
    assert.equal(textCell("-5", ";"), "'-5");
    assert.equal(textCell("a;b", ";"), '"a;b"');
    assert.equal(textCell('dit "oui"', ";"), '"dit ""oui"""');
    assert.equal(textCell("ligne1\nligne2", ";"), "ligne1 ligne2");
  });

  it("renders the generic file with the facility's conventions", () => {
    const text = renderFile("generic", invoiceEntry(invoice, S), { ...S, csvSeparator: "tab", csvDecimal: "point", csvDateFormat: "iso" });
    const rows = text.trimEnd().split("\r\n");
    assert.equal(rows.length, 5);
    assert.equal(rows[0], "Journal\tDate\tPièce\tCompte\tTiers\tLibellé\tDébit\tCrédit\tÉchéance");
    assert.equal(rows[4], "HA\t2026-12-10\tFF-2026-0001\t4011\tF001\tFacture A-77 Pharma Plus\t0.00\t11900.00\t2027-01-09");
  });

  it("renders Sage 100 with its own conventions whatever the settings say", () => {
    const rows = renderFile("sage100", invoiceEntry(invoice, S), { ...S, csvSeparator: "tab", csvDecimal: "point" }).trimEnd().split("\r\n");
    assert.equal(rows[1], "HA;101226;FF-2026-0001;6011;;Facture A-77 Pharma Plus;6000,00;0,00;");
  });

  it("renders Odoo with the piece's fields on its first line only", () => {
    const rows = renderFile("odoo", [...invoiceEntry(invoice, S), ...paymentEntry({ number: "PA-2026-0001", paidAt: new Date("2026-12-20"), amount: 100, method: "cash", invoiceNumber: invoice.number, supplier }, S)], S).trimEnd().split("\r\n");
    assert.equal(rows[1], "HA,2026-12-10,FF-2026-0001,6011,,Facture A-77 Pharma Plus,6000.00,0.00");
    assert.equal(rows[2], ",,,6041,,Facture A-77 Pharma Plus,4000.00,0.00");
    assert.equal(rows[4], ",,,4011,Pharma Plus,Facture A-77 Pharma Plus,0.00,11900.00");
    assert.match(rows[5], /^CA,2026-12-20,PA-2026-0001,4011,Pharma Plus,/);
  });
});
