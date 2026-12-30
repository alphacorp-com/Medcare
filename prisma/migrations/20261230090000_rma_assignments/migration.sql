-- Which national monthly report (RMA 1, 2 or 3) the facility files, from which month. Append-only:
-- a change adds a line, so past months keep the form they were filed with.
CREATE TYPE "tenant_template"."FacilityCategory" AS ENUM ('general_hospital', 'central_hospital', 'regional_hospital', 'district_hospital', 'cma', 'csi', 'other');
CREATE TYPE "tenant_template"."RmaType" AS ENUM ('rma1', 'rma2', 'rma3');

CREATE TABLE "tenant_template"."rma_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "category" "tenant_template"."FacilityCategory" NOT NULL,
    "rma_type" "tenant_template"."RmaType" NOT NULL,
    "effective_from" CHAR(6) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rma_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rma_assignments_effective_from_check" CHECK ("effective_from" ~ '^[0-9]{4}(0[1-9]|1[0-2])$')
);

CREATE INDEX "rma_assignments_tenant_id_effective_from_idx" ON "tenant_template"."rma_assignments"("tenant_id", "effective_from");
