-- CreateEnum
CREATE TYPE "tenant_template"."ArticleType" AS ENUM ('medication', 'consumable', 'reagent', 'supply');

-- AlterTable
ALTER TABLE "tenant_template"."medication_inventory" ADD COLUMN     "article_type" "tenant_template"."ArticleType";

