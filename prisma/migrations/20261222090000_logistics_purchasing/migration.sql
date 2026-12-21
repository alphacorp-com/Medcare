
-- CreateEnum
CREATE TYPE "tenant_template"."PurchaseOrderStatus" AS ENUM ('draft', 'approved', 'partially_received', 'received', 'closed', 'cancelled');

-- CreateEnum
CREATE TYPE "tenant_template"."ReceiptOrigin" AS ENUM ('purchase_order', 'direct_purchase', 'donation', 'allocation');

-- CreateTable
CREATE TABLE "tenant_template"."document_sequences" (
    "tenant_id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("tenant_id","kind","year")
);

-- CreateTable
CREATE TABLE "tenant_template"."purchase_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "tenant_template"."PurchaseOrderStatus" NOT NULL DEFAULT 'draft',
    "expected_at" DATE,
    "notes" TEXT,
    "currency" VARCHAR(6) NOT NULL DEFAULT 'XAF',
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "close_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."purchase_order_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "units_per_package" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "received_units" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."goods_receipts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "origin" "tenant_template"."ReceiptOrigin" NOT NULL,
    "order_id" UUID,
    "supplier_id" UUID,
    "location_id" UUID NOT NULL,
    "reason" VARCHAR(255),
    "reference" VARCHAR(80),
    "received_at" TIMESTAMPTZ NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."goods_receipt_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "order_line_id" UUID,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "lot_number" VARCHAR(60) NOT NULL,
    "expiry_date" DATE,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(12,2),

    CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_orders_tenant_id_status_idx" ON "tenant_template"."purchase_orders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_idx" ON "tenant_template"."purchase_orders"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_tenant_id_number_key" ON "tenant_template"."purchase_orders"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "purchase_order_lines_order_id_idx" ON "tenant_template"."purchase_order_lines"("order_id");

-- CreateIndex
CREATE INDEX "purchase_order_lines_tenant_id_idx" ON "tenant_template"."purchase_order_lines"("tenant_id");

-- CreateIndex
CREATE INDEX "goods_receipts_tenant_id_origin_received_at_idx" ON "tenant_template"."goods_receipts"("tenant_id", "origin", "received_at");

-- CreateIndex
CREATE INDEX "goods_receipts_order_id_idx" ON "tenant_template"."goods_receipts"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_tenant_id_number_key" ON "tenant_template"."goods_receipts"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "goods_receipt_lines_receipt_id_idx" ON "tenant_template"."goods_receipt_lines"("receipt_id");

-- CreateIndex
CREATE INDEX "goods_receipt_lines_tenant_id_idx" ON "tenant_template"."goods_receipt_lines"("tenant_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tenant_template"."purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipts" ADD CONSTRAINT "goods_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tenant_template"."purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipts" ADD CONSTRAINT "goods_receipts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "tenant_template"."goods_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "tenant_template"."purchase_order_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ── Integrity (defence in depth: lib/logistics/purchasing validates first) ────────
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_units_per_package_positive" CHECK ("units_per_package" > 0);
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_unit_price_non_negative" CHECK ("unit_price" >= 0);
-- Never more received than ordered (in stock units).
ALTER TABLE "tenant_template"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_received_within_ordered" CHECK ("received_units" >= 0 AND "received_units" <= "quantity" * "units_per_package");
ALTER TABLE "tenant_template"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_quantity_positive" CHECK ("quantity" > 0);
-- A receipt from an order names it; any other receipt gives its reason.
ALTER TABLE "tenant_template"."goods_receipts" ADD CONSTRAINT "goods_receipts_order_matches_origin" CHECK (("origin" = 'purchase_order') = ("order_id" IS NOT NULL));
ALTER TABLE "tenant_template"."goods_receipts" ADD CONSTRAINT "goods_receipts_reason_without_order" CHECK ("origin" = 'purchase_order' OR length(btrim(coalesce("reason", ''))) > 0);
