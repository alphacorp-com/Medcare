-- CreateEnum
CREATE TYPE "tenant_template"."InvoiceStatus" AS ENUM ('recorded', 'validated', 'partially_paid', 'paid', 'cancelled');

-- CreateEnum
CREATE TYPE "tenant_template"."SupplierPaymentMethod" AS ENUM ('cash', 'bank_transfer', 'cheque', 'mobile_money');

-- AlterTable
ALTER TABLE "tenant_template"."medication_inventory" ADD COLUMN     "average_cost" DECIMAL(14,4);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "order_id" UUID,
    "supplier_ref" VARCHAR(60) NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "status" "tenant_template"."InvoiceStatus" NOT NULL DEFAULT 'recorded',
    "currency" VARCHAR(6) NOT NULL DEFAULT 'XAF',
    "subtotal" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "match_reason" VARCHAR(500),
    "cancel_reason" VARCHAR(500),
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_invoice_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "order_line_id" UUID,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "discrepancies" VARCHAR(60),

    CONSTRAINT "supplier_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "paid_at" DATE NOT NULL,
    "method" "tenant_template"."SupplierPaymentMethod" NOT NULL,
    "reference" VARCHAR(80),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_invoices_tenant_id_status_idx" ON "tenant_template"."supplier_invoices"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "supplier_invoices_supplier_id_idx" ON "tenant_template"."supplier_invoices"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_tenant_id_number_key" ON "tenant_template"."supplier_invoices"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "supplier_invoice_lines_invoice_id_idx" ON "tenant_template"."supplier_invoice_lines"("invoice_id");

-- CreateIndex
CREATE INDEX "supplier_invoice_lines_order_line_id_idx" ON "tenant_template"."supplier_invoice_lines"("order_line_id");

-- CreateIndex
CREATE INDEX "supplier_payments_invoice_id_idx" ON "tenant_template"."supplier_payments"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_number_key" ON "tenant_template"."supplier_payments"("tenant_id", "number");

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoices" ADD CONSTRAINT "supplier_invoices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoices" ADD CONSTRAINT "supplier_invoices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tenant_template"."purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "tenant_template"."supplier_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "tenant_template"."purchase_order_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_payments" ADD CONSTRAINT "supplier_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "tenant_template"."supplier_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity rules the application also checks, kept in the database as the last line of defence.
ALTER TABLE "tenant_template"."medication_inventory"
  ADD CONSTRAINT "medication_inventory_average_cost_non_negative" CHECK ("average_cost" IS NULL OR "average_cost" >= 0);

ALTER TABLE "tenant_template"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_amounts_valid" CHECK ("subtotal" >= 0 AND "tax_amount" >= 0 AND "total" = "subtotal" + "tax_amount"),
  ADD CONSTRAINT "supplier_invoices_paid_range" CHECK ("paid_amount" >= 0 AND "paid_amount" <= "total"),
  ADD CONSTRAINT "supplier_invoices_paid_status" CHECK ("status" <> 'paid' OR "paid_amount" = "total"),
  ADD CONSTRAINT "supplier_invoices_unpaid_status" CHECK ("status" <> 'recorded' OR "paid_amount" = 0),
  ADD CONSTRAINT "supplier_invoices_due_after_invoice" CHECK ("due_date" IS NULL OR "due_date" >= "invoice_date");

ALTER TABLE "tenant_template"."supplier_invoice_lines"
  ADD CONSTRAINT "supplier_invoice_lines_amounts_valid" CHECK ("quantity" > 0 AND "unit_price" >= 0);

ALTER TABLE "tenant_template"."supplier_payments"
  ADD CONSTRAINT "supplier_payments_amount_positive" CHECK ("amount" > 0);

-- The same supplier invoice is entered once (a cancelled one can be entered again).
CREATE UNIQUE INDEX "supplier_invoices_supplier_ref_active" ON "tenant_template"."supplier_invoices" ("tenant_id", "supplier_id", "supplier_ref") WHERE "status" <> 'cancelled';
