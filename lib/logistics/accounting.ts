// Accounting export (docs/adr/0003): the settings of the facility, and the files that carry its
// validated supplier invoices and its payments to the accountant's software. Every invoice and
// payment leaves in exactly one file: the export locks the rows it takes and marks them.
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  SETTINGS_SUGGESTION,
  UnbalancedEntryError,
  exportFilename,
  invoiceEntry,
  paymentEntry,
  renderFile,
  type AccountingFormatInput,
  type AccountingSettingsValues,
  type EntryLine,
} from "@/lib/logistics/accounting-export";
import { ACCOUNT_FIELDS, JOURNAL_FIELDS } from "@/lib/logistics/accounting-input";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { audit, ServicesError, TX_OPTIONS, type Actor } from "@/lib/logistics/services-core";

const SETTINGS_SELECT = Object.fromEntries(
  [...ACCOUNT_FIELDS, ...JOURNAL_FIELDS, "csvSeparator", "csvDecimal", "csvDateFormat"].map((field) => [field, true])
) as Record<(typeof ACCOUNT_FIELDS)[number] | (typeof JOURNAL_FIELDS)[number] | "csvSeparator" | "csvDecimal" | "csvDateFormat", true>;

// Invoices that count as purchases: validated ones, whatever their payment state.
const EXPORTABLE = ["validated", "partially_paid", "paid"];
const LIST_LIMIT = 100;

// The file conventions are plain text columns; the CHECK constraint of the table and parseSettings
// keep them within the known values.
async function loadSettings(tenantId: string) {
  return (await prisma.accountingSettings.findUnique({ where: { tenantId }, select: SETTINGS_SELECT })) as AccountingSettingsValues | null;
}

// Without a saved row the suggestion is shown, flagged as not confirmed.
export async function getSettings(tenantId: string) {
  const row = await loadSettings(tenantId);
  return { configured: row !== null, settings: row ?? SETTINGS_SUGGESTION };
}

export async function saveSettings(actor: Actor, values: AccountingSettingsValues) {
  const saved = await prisma.accountingSettings.upsert({
    where: { tenantId: actor.tenantId },
    create: { tenantId: actor.tenantId, ...values, updatedById: actor.userId },
    update: { ...values, updatedById: actor.userId },
    select: { id: true },
  });
  await audit(actor, "logistics.accounting.settings", "AccountingSettings", saved.id, { ...values });
}

export async function pending(tenantId: string) {
  const [invoices, payments] = await Promise.all([
    prisma.supplierInvoice.count({ where: { tenantId, exportId: null, status: { in: EXPORTABLE as never } } }),
    prisma.supplierPayment.count({ where: { tenantId, exportId: null } }),
  ]);
  return { invoices, payments };
}

export async function listExports(tenantId: string) {
  const rows = await prisma.accountingExport.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: { id: true, number: true, format: true, filename: true, invoiceCount: true, paymentCount: true, entryCount: true, totalAmount: true, createdAt: true },
  });
  return rows.map((r) => ({ ...r, totalAmount: Number(r.totalAmount) }));
}

// The file exactly as it was generated.
export async function exportFile(tenantId: string, id: string) {
  return prisma.accountingExport.findFirst({ where: { id, tenantId }, select: { filename: true, content: true } });
}

// Takes every validated invoice and payment not exported yet, writes the file, marks them. The rows
// are locked first (FOR UPDATE, in id order): a second export started at the same time waits, then
// finds them taken. Nothing to export, or an entry that does not balance, writes nothing.
export async function createExport(actor: Actor, format: AccountingFormatInput) {
  const settings = await loadSettings(actor.tenantId);
  if (!settings) throw new ServicesError("accounting_not_configured");
  let result: { id: string; number: string; filename: string; invoiceCount: number; paymentCount: number; entryCount: number };
  try {
    result = await prisma.$transaction(async (tx) => {
      const invoiceIds = (
        await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT id FROM "tenant_template"."supplier_invoices"
          WHERE tenant_id = ${actor.tenantId}::uuid AND export_id IS NULL AND status::text IN (${Prisma.join(EXPORTABLE)})
          ORDER BY id FOR UPDATE
        `)
      ).map((r) => r.id);
      const paymentIds = (
        await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT id FROM "tenant_template"."supplier_payments"
          WHERE tenant_id = ${actor.tenantId}::uuid AND export_id IS NULL
          ORDER BY id FOR UPDATE
        `)
      ).map((r) => r.id);
      if (invoiceIds.length + paymentIds.length === 0) throw new ServicesError("nothing_to_export");

      const supplier = { select: { code: true, name: true } };
      const invoices = await tx.supplierInvoice.findMany({
        where: { id: { in: invoiceIds } },
        orderBy: [{ invoiceDate: "asc" }, { number: "asc" }],
        include: { supplier, lines: { include: { item: { select: { articleType: true } } } } },
      });
      const payments = await tx.supplierPayment.findMany({
        where: { id: { in: paymentIds } },
        orderBy: [{ paidAt: "asc" }, { number: "asc" }],
        include: { invoice: { select: { number: true, supplier } } },
      });
      const entries: EntryLine[] = [
        ...invoices.flatMap((i) =>
          invoiceEntry(
            {
              number: i.number,
              supplierRef: i.supplierRef,
              invoiceDate: i.invoiceDate,
              dueDate: i.dueDate,
              taxAmount: Number(i.taxAmount),
              total: Number(i.total),
              supplier: i.supplier,
              lines: i.lines.map((l) => ({ quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), articleType: l.item.articleType })),
            },
            settings
          )
        ),
        ...payments.flatMap((p) => paymentEntry({ number: p.number, paidAt: p.paidAt, amount: Number(p.amount), method: p.method, invoiceNumber: p.invoice.number, supplier: p.invoice.supplier }, settings)),
      ];
      const number = await nextDocumentNumber(tx, actor.tenantId, "EX");
      const id = randomUUID();
      const filename = exportFilename(number, format);
      await tx.accountingExport.create({
        data: {
          id,
          tenantId: actor.tenantId,
          number,
          format,
          filename,
          content: renderFile(format, entries, settings),
          invoiceCount: invoices.length,
          paymentCount: payments.length,
          entryCount: entries.length,
          totalAmount: entries.reduce((sum, l) => sum + l.debit, 0) / 100,
          createdById: actor.userId,
        },
      });
      await tx.supplierInvoice.updateMany({ where: { id: { in: invoiceIds } }, data: { exportId: id } });
      await tx.supplierPayment.updateMany({ where: { id: { in: paymentIds } }, data: { exportId: id } });
      return { id, number, filename, invoiceCount: invoices.length, paymentCount: payments.length, entryCount: entries.length };
    }, TX_OPTIONS);
  } catch (error) {
    if (error instanceof UnbalancedEntryError) {
      console.error("[accounting export] entry does not balance:", error.piece);
      throw new ServicesError("entry_unbalanced");
    }
    throw error;
  }
  await audit(actor, "logistics.accounting.export", "AccountingExport", result.id, { number: result.number, format, invoices: result.invoiceCount, payments: result.paymentCount });
  return result;
}
