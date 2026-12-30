-- Blood bank (docs/adr/0009): product, group and expiry of a bag, crossmatch before a
-- transfusion, and the derogation used when one was needed. Existing bags become whole blood
-- without group nor expiry: both must be filled in before they can be released or transfused.
CREATE TYPE "tenant_template"."BloodProduct" AS ENUM ('whole_blood', 'red_cells', 'plasma', 'platelets');
CREATE TYPE "tenant_template"."BloodCrossmatchResult" AS ENUM ('compatible', 'incompatible');
CREATE TYPE "tenant_template"."BloodDerogation" AS ENUM ('rh_mismatch', 'emergency_unknown_group');

ALTER TABLE "tenant_template"."blood_donations"
  ADD COLUMN "product" "tenant_template"."BloodProduct" NOT NULL DEFAULT 'whole_blood',
  ADD COLUMN "blood_group" VARCHAR(5),
  ADD COLUMN "expires_at" DATE,
  ADD COLUMN "crossmatch_patient_id" UUID,
  ADD COLUMN "crossmatch_result" "tenant_template"."BloodCrossmatchResult",
  ADD COLUMN "crossmatch_at" TIMESTAMPTZ,
  ADD COLUMN "crossmatch_by_id" UUID,
  ADD COLUMN "recipient_blood_group" VARCHAR(5),
  ADD COLUMN "derogation" "tenant_template"."BloodDerogation",
  ADD COLUMN "derogation_reason" VARCHAR(200);
