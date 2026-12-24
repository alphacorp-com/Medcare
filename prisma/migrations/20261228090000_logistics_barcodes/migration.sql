-- Logistics: codes printed on articles (GTIN or internal label), several per article.
CREATE TABLE "tenant_template"."article_barcodes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "packaging_id" UUID,
    "code" VARCHAR(64) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_barcodes_pkey" PRIMARY KEY ("id"),
    -- Printable ASCII only, no surrounding space (what the parser stores).
    CONSTRAINT "article_barcodes_code_check" CHECK ("code" ~ '^[!-~]([ -~]*[!-~])?$')
);

CREATE UNIQUE INDEX "article_barcodes_tenant_id_code_key" ON "tenant_template"."article_barcodes"("tenant_id", "code");
CREATE INDEX "article_barcodes_item_id_idx" ON "tenant_template"."article_barcodes"("item_id");

ALTER TABLE "tenant_template"."article_barcodes" ADD CONSTRAINT "article_barcodes_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "tenant_template"."medication_inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."article_barcodes" ADD CONSTRAINT "article_barcodes_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "tenant_template"."article_packagings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
