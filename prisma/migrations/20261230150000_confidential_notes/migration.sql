-- Confidential notes (docs/adr/0008): a note marked confidential is read by its author and by
-- the roles granted the right below. Both columns default to false: nothing changes for existing rows.
ALTER TABLE "tenant_template"."medical_records" ADD COLUMN "is_confidential" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tenant_template"."roles" ADD COLUMN "can_read_confidential_notes" BOOLEAN NOT NULL DEFAULT false;
