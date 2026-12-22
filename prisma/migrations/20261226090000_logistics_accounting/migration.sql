-- CreateEnum
CREATE TYPE "tenant_template"."AccountingFormat" AS ENUM ('generic', 'sage100', 'odoo');

-- AlterTable
ALTER TABLE "tenant_template"."supplier_invoices" ADD COLUMN     "export_id" UUID;

-- AlterTable
ALTER TABLE "tenant_template"."supplier_payments" ADD COLUMN     "export_id" UUID;

-- CreateTable
CREATE TABLE "tenant_template"."accounting_settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "supplier_account" VARCHAR(20) NOT NULL,
    "vat_account" VARCHAR(20) NOT NULL,
    "expense_medication" VARCHAR(20) NOT NULL,
    "expense_consumable" VARCHAR(20) NOT NULL,
    "expense_reagent" VARCHAR(20) NOT NULL,
    "expense_supply" VARCHAR(20) NOT NULL,
    "expense_default" VARCHAR(20) NOT NULL,
    "cash_account" VARCHAR(20) NOT NULL,
    "bank_account" VARCHAR(20) NOT NULL,
    "mobile_account" VARCHAR(20) NOT NULL,
    "purchases_journal" VARCHAR(10) NOT NULL,
    "cash_journal" VARCHAR(10) NOT NULL,
    "bank_journal" VARCHAR(10) NOT NULL,
    "mobile_journal" VARCHAR(10) NOT NULL,
    "csv_separator" VARCHAR(10) NOT NULL DEFAULT 'semicolon',
    "csv_decimal" VARCHAR(10) NOT NULL DEFAULT 'comma',
    "csv_date_format" VARCHAR(12) NOT NULL DEFAULT 'dmy',
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "accounting_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."accounting_exports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "format" "tenant_template"."AccountingFormat" NOT NULL,
    "filename" VARCHAR(120) NOT NULL,
    "content" TEXT NOT NULL,
    "invoice_count" INTEGER NOT NULL,
    "payment_count" INTEGER NOT NULL,
    "entry_count" INTEGER NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounting_settings_tenant_id_key" ON "tenant_template"."accounting_settings"("tenant_id");

-- CreateIndex
CREATE INDEX "accounting_exports_tenant_id_created_at_idx" ON "tenant_template"."accounting_exports"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_exports_tenant_id_number_key" ON "tenant_template"."accounting_exports"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "supplier_invoices_export_id_idx" ON "tenant_template"."supplier_invoices"("export_id");

-- CreateIndex
CREATE INDEX "supplier_payments_export_id_idx" ON "tenant_template"."supplier_payments"("export_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoices" ADD CONSTRAINT "supplier_invoices_export_id_fkey" FOREIGN KEY ("export_id") REFERENCES "tenant_template"."accounting_exports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_payments" ADD CONSTRAINT "supplier_payments_export_id_fkey" FOREIGN KEY ("export_id") REFERENCES "tenant_template"."accounting_exports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Conventions the application also checks: a stored export carries entries, and its settings only
-- hold values the export code understands.
ALTER TABLE "tenant_template"."accounting_exports"
  ADD CONSTRAINT "accounting_exports_counts_check" CHECK (invoice_count >= 0 AND payment_count >= 0 AND entry_count > 0 AND invoice_count + payment_count > 0 AND total_amount > 0);

ALTER TABLE "tenant_template"."accounting_settings"
  ADD CONSTRAINT "accounting_settings_csv_check" CHECK (
    csv_separator IN ('semicolon', 'comma', 'tab')
    AND csv_decimal IN ('comma', 'point')
    AND csv_date_format IN ('iso', 'dmy', 'dmy_compact')
  );
