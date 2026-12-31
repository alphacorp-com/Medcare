-- Staff leave: types set by the facility, requests with an advisory opinion and a decision,
-- yearly balances (docs/adr/0020). Additive: no existing row changes.

-- CreateEnum
CREATE TYPE "tenant_template"."LeaveDayCount" AS ENUM ('calendar', 'working_days');
CREATE TYPE "tenant_template"."LeaveRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
CREATE TYPE "tenant_template"."LeaveOpinion" AS ENUM ('favourable', 'unfavourable');

-- AlterTable
ALTER TABLE "tenant_template"."staff_members" ADD COLUMN "department_id" UUID;

-- CreateTable
CREATE TABLE "tenant_template"."leave_types" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "annual_days" INTEGER,
    "day_count" "tenant_template"."LeaveDayCount" NOT NULL DEFAULT 'calendar',
    "carry_over_max_days" INTEGER NOT NULL DEFAULT 0,
    "requires_document" BOOLEAN NOT NULL DEFAULT false,
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_types_days_check" CHECK (("annual_days" IS NULL OR "annual_days" BETWEEN 0 AND 366) AND "carry_over_max_days" BETWEEN 0 AND 366)
);

CREATE TABLE "tenant_template"."leave_balances" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_member_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "entitled_days" INTEGER NOT NULL,
    "carried_days" INTEGER NOT NULL DEFAULT 0,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_balances_days_check" CHECK ("entitled_days" BETWEEN 0 AND 366 AND "carried_days" BETWEEN 0 AND 366)
);

CREATE TABLE "tenant_template"."leave_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_member_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "day_count" "tenant_template"."LeaveDayCount" NOT NULL,
    "reason" VARCHAR(500),
    "status" "tenant_template"."LeaveRequestStatus" NOT NULL DEFAULT 'pending',
    "requested_by_id" UUID NOT NULL,
    "head_opinion" "tenant_template"."LeaveOpinion",
    "head_opinion_note" VARCHAR(300),
    "head_opinion_by_id" UUID,
    "head_opinion_at" TIMESTAMPTZ,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ,
    "decision_note" VARCHAR(300),
    "document_received" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_requests_period_check" CHECK ("end_date" >= "start_date" AND "days" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_tenant_id_name_key" ON "tenant_template"."leave_types"("tenant_id", "name");
CREATE UNIQUE INDEX "leave_balances_staff_member_id_leave_type_id_year_key" ON "tenant_template"."leave_balances"("staff_member_id", "leave_type_id", "year");
CREATE INDEX "leave_balances_tenant_id_year_idx" ON "tenant_template"."leave_balances"("tenant_id", "year");
CREATE INDEX "leave_requests_tenant_id_status_idx" ON "tenant_template"."leave_requests"("tenant_id", "status");
CREATE INDEX "leave_requests_tenant_id_start_date_end_date_idx" ON "tenant_template"."leave_requests"("tenant_id", "start_date", "end_date");
CREATE INDEX "leave_requests_staff_member_id_start_date_idx" ON "tenant_template"."leave_requests"("staff_member_id", "start_date");

-- AddForeignKey
ALTER TABLE "tenant_template"."leave_balances" ADD CONSTRAINT "leave_balances_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."leave_balances" ADD CONSTRAINT "leave_balances_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "tenant_template"."leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."leave_requests" ADD CONSTRAINT "leave_requests_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "tenant_template"."staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "tenant_template"."leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
