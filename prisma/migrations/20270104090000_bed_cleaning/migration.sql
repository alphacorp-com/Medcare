-- A bed a patient has just left must be cleaned before the next admission (docs/adr/0018).
-- Additive: no existing bed changes state.

-- AlterEnum
ALTER TYPE "tenant_template"."BedStatus" ADD VALUE 'cleaning';

-- AlterTable
ALTER TABLE "tenant_template"."beds" ADD COLUMN "cleaning_since" TIMESTAMPTZ;
