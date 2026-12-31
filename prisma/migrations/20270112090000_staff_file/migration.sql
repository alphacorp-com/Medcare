-- Staff file: contact details, contracts, credentials and documents of each person of the
-- staff register (docs/adr/0021). Additive: no existing row changes.

-- CreateEnum
CREATE TYPE "tenant_template"."StaffContractKind" AS ENUM ('permanent', 'fixed_term', 'civil_servant', 'state_contract', 'temporary', 'internship', 'volunteer');
CREATE TYPE "tenant_template"."StaffCredentialKind" AS ENUM ('diploma', 'order_registration', 'practice_licence', 'training');
CREATE TYPE "tenant_template"."StaffDocumentCategory" AS ENUM ('contract', 'diploma', 'order_registration', 'identity', 'medical_fitness', 'other');

-- AlterTable
ALTER TABLE "tenant_template"."staff_members"
    ADD COLUMN "matricule" VARCHAR(40),
    ADD COLUMN "phone" VARCHAR(30),
    ADD COLUMN "emergency_contact_name" VARCHAR(150),
    ADD COLUMN "emergency_contact_phone" VARCHAR(30),
    ADD COLUMN "emergency_contact_relation" VARCHAR(60);

-- CreateTable
CREATE TABLE "tenant_template"."staff_contracts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_member_id" UUID NOT NULL,
    "kind" "tenant_template"."StaffContractKind" NOT NULL,
    "position" VARCHAR(120) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "reference" VARCHAR(80),
    "notes" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "staff_contracts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_contracts_period_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date")
);

CREATE TABLE "tenant_template"."staff_credentials" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_member_id" UUID NOT NULL,
    "kind" "tenant_template"."StaffCredentialKind" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "issuer" VARCHAR(150),
    "reference" VARCHAR(80),
    "issued_on" DATE,
    "expires_on" DATE,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "staff_credentials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_credentials_period_check" CHECK ("issued_on" IS NULL OR "expires_on" IS NULL OR "expires_on" >= "issued_on"),
    CONSTRAINT "staff_credentials_verified_check" CHECK (("verified_by_id" IS NULL) = ("verified_at" IS NULL))
);

CREATE TABLE "tenant_template"."staff_documents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_member_id" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "category" "tenant_template"."StaffDocumentCategory" NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "content" BYTEA NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "removed_at" TIMESTAMPTZ,
    "removed_by_id" UUID,
    "remove_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_contracts_tenant_id_end_date_idx" ON "tenant_template"."staff_contracts"("tenant_id", "end_date");
CREATE INDEX "staff_contracts_staff_member_id_idx" ON "tenant_template"."staff_contracts"("staff_member_id");
CREATE INDEX "staff_credentials_tenant_id_expires_on_idx" ON "tenant_template"."staff_credentials"("tenant_id", "expires_on");
CREATE INDEX "staff_credentials_staff_member_id_idx" ON "tenant_template"."staff_credentials"("staff_member_id");
CREATE INDEX "staff_documents_tenant_id_staff_member_id_idx" ON "tenant_template"."staff_documents"("tenant_id", "staff_member_id");

-- AddForeignKey
ALTER TABLE "tenant_template"."staff_contracts" ADD CONSTRAINT "staff_contracts_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."staff_credentials" ADD CONSTRAINT "staff_credentials_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."staff_documents" ADD CONSTRAINT "staff_documents_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
