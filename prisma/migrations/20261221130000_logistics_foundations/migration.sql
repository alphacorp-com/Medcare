-- Logistics foundations: depot roles and purchase packagings. Additive only.

-- AlterTable
ALTER TABLE "tenant_template"."storage_locations" ADD COLUMN     "is_central" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_tracked" BOOLEAN NOT NULL DEFAULT true;

-- At most one central store per facility.
CREATE UNIQUE INDEX "storage_locations_one_central" ON "tenant_template"."storage_locations"("tenant_id") WHERE "is_central";

-- CreateTable
CREATE TABLE "tenant_template"."article_packagings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "units_per_package" DECIMAL(14,3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_packagings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "article_packagings_units_positive" CHECK ("units_per_package" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "article_packagings_item_id_name_key" ON "tenant_template"."article_packagings"("item_id", "name");

-- CreateIndex
CREATE INDEX "article_packagings_tenant_id_idx" ON "tenant_template"."article_packagings"("tenant_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."article_packagings" ADD CONSTRAINT "article_packagings_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
