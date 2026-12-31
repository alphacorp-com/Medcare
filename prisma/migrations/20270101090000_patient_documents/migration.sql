-- Documents attached to a patient's file (docs/adr/0011): scanned results, letters, images,
-- consents. The file itself is kept in the database. Never deleted: withdrawn with a reason.
CREATE TYPE "tenant_template"."PatientDocumentCategory" AS ENUM ('external_result', 'letter', 'imaging', 'consent', 'other');

CREATE TABLE "tenant_template"."patient_documents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "stay_id" UUID,
    "title" VARCHAR(150) NOT NULL,
    "category" "tenant_template"."PatientDocumentCategory" NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "content" BYTEA NOT NULL,
    "is_confidential" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by_id" UUID NOT NULL,
    "removed_at" TIMESTAMPTZ,
    "removed_by_id" UUID,
    "remove_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_documents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "patient_documents_tenant_id_patient_id_idx" ON "tenant_template"."patient_documents"("tenant_id", "patient_id");
CREATE INDEX "patient_documents_stay_id_idx" ON "tenant_template"."patient_documents"("stay_id");

ALTER TABLE "tenant_template"."patient_documents" ADD CONSTRAINT "patient_documents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "tenant_template"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."patient_documents" ADD CONSTRAINT "patient_documents_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "tenant_template"."stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
