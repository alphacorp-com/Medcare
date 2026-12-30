-- Medication administration record (docs/adr/0010): every dose given, refused or not given to
-- a patient during a stay, for one line of a prescription. Append-only: a wrong entry is
-- voided with a reason, never edited nor deleted.
CREATE TYPE "tenant_template"."MedicationAdministrationStatus" AS ENUM ('given', 'refused', 'not_given');

CREATE TABLE "tenant_template"."medication_administrations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "prescription_id" UUID NOT NULL,
    "line_index" INTEGER NOT NULL,
    "drug_name" VARCHAR(255) NOT NULL,
    "prescribed_dosage" VARCHAR(255),
    "status" "tenant_template"."MedicationAdministrationStatus" NOT NULL,
    "dose" VARCHAR(255),
    "reason" VARCHAR(255),
    "notes" VARCHAR(500),
    "administered_at" TIMESTAMPTZ NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ,
    "voided_by_id" UUID,
    "void_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medication_administrations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "medication_administrations_tenant_id_stay_id_idx" ON "tenant_template"."medication_administrations"("tenant_id", "stay_id");
CREATE INDEX "medication_administrations_prescription_id_line_index_idx" ON "tenant_template"."medication_administrations"("prescription_id", "line_index");

ALTER TABLE "tenant_template"."medication_administrations" ADD CONSTRAINT "medication_administrations_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "tenant_template"."stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."medication_administrations" ADD CONSTRAINT "medication_administrations_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "tenant_template"."prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
