-- CreateEnum
CREATE TYPE "tenant_template"."ExamConsumptionStatus" AS ENUM ('consumed', 'insufficient');

-- AlterTable
ALTER TABLE "tenant_template"."biomedical_equipment" ADD COLUMN     "acquired_at" DATE,
ADD COLUMN     "acquisition_cost" DECIMAL(14,2),
ADD COLUMN     "brand" VARCHAR(80),
ADD COLUMN     "category" VARCHAR(60),
ADD COLUMN     "model" VARCHAR(80),
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "storage_location_id" UUID,
ADD COLUMN     "supplier_id" UUID,
ADD COLUMN     "warranty_until" DATE;

-- CreateTable
CREATE TABLE "tenant_template"."exam_recipe_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "catalog_entry_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_recipe_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."exam_consumptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "result_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "status" "tenant_template"."ExamConsumptionStatus" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_consumptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_template"."api_keys" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "key_prefix" VARCHAR(16) NOT NULL,
    "key_hash" VARCHAR(64) NOT NULL,
    "scopes" TEXT[],
    "expires_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "last_used_at" TIMESTAMPTZ,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exam_recipe_lines_tenant_id_idx" ON "tenant_template"."exam_recipe_lines"("tenant_id");

-- CreateIndex
CREATE INDEX "exam_recipe_lines_item_id_idx" ON "tenant_template"."exam_recipe_lines"("item_id");

-- CreateIndex
CREATE INDEX "exam_recipe_lines_location_id_idx" ON "tenant_template"."exam_recipe_lines"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_recipe_lines_catalog_entry_id_item_id_key" ON "tenant_template"."exam_recipe_lines"("catalog_entry_id", "item_id");

-- CreateIndex
CREATE INDEX "exam_consumptions_tenant_id_status_idx" ON "tenant_template"."exam_consumptions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "exam_consumptions_item_id_idx" ON "tenant_template"."exam_consumptions"("item_id");

-- CreateIndex
CREATE INDEX "exam_consumptions_location_id_idx" ON "tenant_template"."exam_consumptions"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_consumptions_result_id_item_id_key" ON "tenant_template"."exam_consumptions"("result_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "tenant_template"."api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "api_keys_tenant_id_idx" ON "tenant_template"."api_keys"("tenant_id");

-- CreateIndex
CREATE INDEX "biomedical_equipment_supplier_id_idx" ON "tenant_template"."biomedical_equipment"("supplier_id");

-- CreateIndex
CREATE INDEX "biomedical_equipment_storage_location_id_idx" ON "tenant_template"."biomedical_equipment"("storage_location_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."biomedical_equipment" ADD CONSTRAINT "biomedical_equipment_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "tenant_template"."suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."biomedical_equipment" ADD CONSTRAINT "biomedical_equipment_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_recipe_lines" ADD CONSTRAINT "exam_recipe_lines_catalog_entry_id_fkey" FOREIGN KEY ("catalog_entry_id") REFERENCES "tenant_template"."exam_catalog_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_recipe_lines" ADD CONSTRAINT "exam_recipe_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_recipe_lines" ADD CONSTRAINT "exam_recipe_lines_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_consumptions" ADD CONSTRAINT "exam_consumptions_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "tenant_template"."exam_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_consumptions" ADD CONSTRAINT "exam_consumptions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."exam_consumptions" ADD CONSTRAINT "exam_consumptions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "tenant_template"."storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Values the application also checks.
ALTER TABLE "tenant_template"."biomedical_equipment"
  ADD CONSTRAINT "biomedical_equipment_cost_check" CHECK (acquisition_cost IS NULL OR acquisition_cost >= 0);

ALTER TABLE "tenant_template"."exam_recipe_lines"
  ADD CONSTRAINT "exam_recipe_lines_quantity_check" CHECK (quantity > 0);

ALTER TABLE "tenant_template"."exam_consumptions"
  ADD CONSTRAINT "exam_consumptions_quantity_check" CHECK (quantity > 0);

ALTER TABLE "tenant_template"."api_keys"
  ADD CONSTRAINT "api_keys_check" CHECK (char_length(key_hash) = 64 AND cardinality(scopes) > 0);
