-- CreateEnum
CREATE TYPE "tenant_template"."PriceRequestStatus" AS ENUM ('open', 'closed');

-- CreateEnum
CREATE TYPE "tenant_template"."QuoteStatus" AS ENUM ('received', 'accepted', 'rejected');

-- AlterTable
ALTER TABLE "tenant_template"."purchase_orders" ADD COLUMN     "quote_id" UUID;

-- CreateTable
CREATE TABLE "tenant_template"."price_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "status" "tenant_template"."PriceRequestStatus" NOT NULL DEFAULT 'open',
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ,

    CONSTRAINT "price_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."price_request_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "price_request_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."price_request_suppliers" (
    "request_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,

    CONSTRAINT "price_request_suppliers_pkey" PRIMARY KEY ("request_id","supplier_id")
);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_quotes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "request_id" UUID,
    "reference" VARCHAR(80),
    "valid_until" DATE,
    "status" "tenant_template"."QuoteStatus" NOT NULL DEFAULT 'received',
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_quote_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "supplier_quote_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."supplier_prices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "source" VARCHAR(10) NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_requests_tenant_id_status_idx" ON "tenant_template"."price_requests"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "price_requests_tenant_id_number_key" ON "tenant_template"."price_requests"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "price_request_lines_request_id_idx" ON "tenant_template"."price_request_lines"("request_id");

-- CreateIndex
CREATE INDEX "supplier_quotes_tenant_id_status_idx" ON "tenant_template"."supplier_quotes"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "supplier_quotes_request_id_idx" ON "tenant_template"."supplier_quotes"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_quotes_tenant_id_number_key" ON "tenant_template"."supplier_quotes"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "supplier_quote_lines_quote_id_idx" ON "tenant_template"."supplier_quote_lines"("quote_id");

-- CreateIndex
CREATE INDEX "supplier_prices_tenant_id_supplier_id_idx" ON "tenant_template"."supplier_prices"("tenant_id", "supplier_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."purchase_orders" ADD CONSTRAINT "purchase_orders_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "tenant_template"."supplier_quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."price_request_lines" ADD CONSTRAINT "price_request_lines_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "tenant_template"."price_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."price_request_lines" ADD CONSTRAINT "price_request_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."price_request_lines" ADD CONSTRAINT "price_request_lines_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."price_request_suppliers" ADD CONSTRAINT "price_request_suppliers_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "tenant_template"."price_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."price_request_suppliers" ADD CONSTRAINT "price_request_suppliers_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_quotes" ADD CONSTRAINT "supplier_quotes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_quotes" ADD CONSTRAINT "supplier_quotes_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "tenant_template"."price_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_quote_lines" ADD CONSTRAINT "supplier_quote_lines_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "tenant_template"."supplier_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_quote_lines" ADD CONSTRAINT "supplier_quote_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_quote_lines" ADD CONSTRAINT "supplier_quote_lines_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_prices" ADD CONSTRAINT "supplier_prices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_prices" ADD CONSTRAINT "supplier_prices_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."supplier_prices" ADD CONSTRAINT "supplier_prices_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One price per supplier, article and packaging; the packaging may be absent (price per stock unit).
CREATE UNIQUE INDEX "supplier_prices_with_packaging" ON "tenant_template"."supplier_prices" ("supplier_id", "item_id", "packaging_id") WHERE "packaging_id" IS NOT NULL;
CREATE UNIQUE INDEX "supplier_prices_without_packaging" ON "tenant_template"."supplier_prices" ("supplier_id", "item_id") WHERE "packaging_id" IS NULL;

ALTER TABLE "tenant_template"."supplier_prices" ADD CONSTRAINT "supplier_prices_price_non_negative" CHECK ("unit_price" >= 0);
ALTER TABLE "tenant_template"."supplier_prices" ADD CONSTRAINT "supplier_prices_source_known" CHECK ("source" IN ('quote', 'order'));
ALTER TABLE "tenant_template"."supplier_quote_lines" ADD CONSTRAINT "supplier_quote_lines_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "tenant_template"."supplier_quote_lines" ADD CONSTRAINT "supplier_quote_lines_price_non_negative" CHECK ("unit_price" >= 0);
ALTER TABLE "tenant_template"."price_request_lines" ADD CONSTRAINT "price_request_lines_quantity_positive" CHECK ("quantity" > 0);
