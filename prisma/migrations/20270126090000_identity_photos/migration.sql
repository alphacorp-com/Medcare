-- Identity photo of a patient or of a staff member (docs/adr/0023). Additive.

-- CreateTable
CREATE TABLE "tenant_template"."identity_photos" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "patient_id" UUID,
    "staff_member_id" UUID,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "content" BYTEA NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "identity_photos_pkey" PRIMARY KEY ("id"),
    -- A photo belongs to one patient or to one staff member, never to both nor to nobody.
    CONSTRAINT "identity_photos_subject_check" CHECK (("patient_id" IS NULL) <> ("staff_member_id" IS NULL)),
    CONSTRAINT "identity_photos_size_check" CHECK ("size_bytes" BETWEEN 1 AND 524288)
);

-- CreateIndex
CREATE UNIQUE INDEX "identity_photos_patient_id_key" ON "tenant_template"."identity_photos"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "identity_photos_staff_member_id_key" ON "tenant_template"."identity_photos"("staff_member_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."identity_photos" ADD CONSTRAINT "identity_photos_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "tenant_template"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_template"."identity_photos" ADD CONSTRAINT "identity_photos_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
