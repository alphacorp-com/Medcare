-- CreateEnum
CREATE TYPE "tenant_template"."InternalRequestStatus" AS ENUM ('submitted', 'approved', 'served', 'rejected', 'cancelled');

-- CreateEnum
CREATE TYPE "tenant_template"."StockCountStatus" AS ENUM ('open', 'validated', 'cancelled');

-- AlterEnum
ALTER TYPE "tenant_template"."StockMovementType" ADD VALUE 'consumption';

-- CreateTable
CREATE TABLE "tenant_template"."internal_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "status" "tenant_template"."InternalRequestStatus" NOT NULL DEFAULT 'submitted',
    "from_location_id" UUID NOT NULL,
    "to_location_id" UUID NOT NULL,
    "notes" TEXT,
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ,
    "decision_note" VARCHAR(500),
    "served_by_id" UUID,
    "served_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "internal_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."internal_request_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "approved_quantity" DECIMAL(14,3),
    "served_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,

    CONSTRAINT "internal_request_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."consumption_declarations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "location_id" UUID NOT NULL,
    "consumed_at" TIMESTAMPTZ NOT NULL,
    "reason" VARCHAR(255),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consumption_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."consumption_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "declaration_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "consumption_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."stock_counts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "location_id" UUID NOT NULL,
    "status" "tenant_template"."StockCountStatus" NOT NULL DEFAULT 'open',
    "notes" TEXT,
    "opened_by_id" UUID NOT NULL,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."stock_count_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "expected_quantity" DECIMAL(14,3) NOT NULL,
    "counted_quantity" DECIMAL(14,3),

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "internal_requests_tenant_id_status_idx" ON "tenant_template"."internal_requests"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "internal_requests_tenant_id_number_key" ON "tenant_template"."internal_requests"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "internal_request_lines_request_id_item_id_key" ON "tenant_template"."internal_request_lines"("request_id", "item_id");

-- CreateIndex
CREATE INDEX "consumption_declarations_tenant_id_consumed_at_idx" ON "tenant_template"."consumption_declarations"("tenant_id", "consumed_at");

-- CreateIndex
CREATE UNIQUE INDEX "consumption_declarations_tenant_id_number_key" ON "tenant_template"."consumption_declarations"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "consumption_lines_declaration_id_item_id_key" ON "tenant_template"."consumption_lines"("declaration_id", "item_id");

-- CreateIndex
CREATE INDEX "stock_counts_tenant_id_status_idx" ON "tenant_template"."stock_counts"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_tenant_id_number_key" ON "tenant_template"."stock_counts"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_lines_count_id_lot_id_key" ON "tenant_template"."stock_count_lines"("count_id", "lot_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."internal_requests" ADD CONSTRAINT "internal_requests_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."internal_requests" ADD CONSTRAINT "internal_requests_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."internal_request_lines" ADD CONSTRAINT "internal_request_lines_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "tenant_template"."internal_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."internal_request_lines" ADD CONSTRAINT "internal_request_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."consumption_declarations" ADD CONSTRAINT "consumption_declarations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."consumption_lines" ADD CONSTRAINT "consumption_lines_declaration_id_fkey" FOREIGN KEY ("declaration_id") REFERENCES "tenant_template"."consumption_declarations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."consumption_lines" ADD CONSTRAINT "consumption_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."stock_counts" ADD CONSTRAINT "stock_counts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."stock_count_lines" ADD CONSTRAINT "stock_count_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "tenant_template"."stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."stock_count_lines" ADD CONSTRAINT "stock_count_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."stock_count_lines" ADD CONSTRAINT "stock_count_lines_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "tenant_template"."stock_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integrity rules the application also checks, kept in the database as the last line of defence.
ALTER TABLE "tenant_template"."internal_requests"
  ADD CONSTRAINT "internal_requests_depots_differ" CHECK ("from_location_id" <> "to_location_id");

ALTER TABLE "tenant_template"."internal_request_lines"
  ADD CONSTRAINT "internal_request_lines_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "internal_request_lines_approved_range" CHECK ("approved_quantity" IS NULL OR ("approved_quantity" >= 0 AND "approved_quantity" <= "quantity")),
  ADD CONSTRAINT "internal_request_lines_served_range" CHECK ("served_quantity" >= 0 AND "served_quantity" <= COALESCE("approved_quantity", 0));

ALTER TABLE "tenant_template"."consumption_lines"
  ADD CONSTRAINT "consumption_lines_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "tenant_template"."stock_count_lines"
  ADD CONSTRAINT "stock_count_lines_quantities_valid" CHECK ("expected_quantity" >= 0 AND ("counted_quantity" IS NULL OR "counted_quantity" >= 0));

-- One open inventory per depot at a time.
CREATE UNIQUE INDEX "stock_counts_one_open_per_depot" ON "tenant_template"."stock_counts" ("tenant_id", "location_id") WHERE "status" = 'open';
