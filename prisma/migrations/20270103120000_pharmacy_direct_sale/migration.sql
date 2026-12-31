-- Direct pharmacy sales (docs/adr/0017).
-- A sale over the counter is a prescription of kind 'direct_sale', created and validated by
-- the pharmacy; it may have no patient (anonymous customer). Its invoice and its dispensing
-- rows then have no patient either. No existing row is modified: every existing prescription
-- gets kind 'prescribed' and keeps its patient.
CREATE TYPE "tenant_template"."PrescriptionKind" AS ENUM ('prescribed', 'direct_sale');

ALTER TABLE "tenant_template"."prescriptions"
  ADD COLUMN "kind" "tenant_template"."PrescriptionKind" NOT NULL DEFAULT 'prescribed',
  ADD COLUMN "external_prescriber" VARCHAR(150),
  ALTER COLUMN "patient_id" DROP NOT NULL;

ALTER TABLE "tenant_template"."drug_dispensings" ALTER COLUMN "patient_id" DROP NOT NULL;
ALTER TABLE "tenant_template"."patient_invoices" ALTER COLUMN "patient_id" DROP NOT NULL;

-- Defence in depth: whatever the application does, only a direct sale can lack a patient,
-- and an invoice without a patient has neither a stay nor a coverage.
ALTER TABLE "tenant_template"."prescriptions"
  ADD CONSTRAINT "prescriptions_patient_required_unless_direct_sale"
  CHECK ("patient_id" IS NOT NULL OR ("kind" = 'direct_sale' AND "stay_id" IS NULL));

ALTER TABLE "tenant_template"."patient_invoices"
  ADD CONSTRAINT "patient_invoices_anonymous_without_stay_or_coverage"
  CHECK ("patient_id" IS NOT NULL OR ("stay_id" IS NULL AND "coverage_id" IS NULL AND "authorization_id" IS NULL));
