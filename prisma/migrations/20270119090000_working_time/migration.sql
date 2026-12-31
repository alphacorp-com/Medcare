-- Working time: the facility's counting rules, its public holidays and the movements of the
-- hours counters (docs/adr/0022). Additive: no existing row changes.

-- CreateEnum
CREATE TYPE "tenant_template"."WeekendDays" AS ENUM ('sunday', 'saturday_sunday');
CREATE TYPE "tenant_template"."TimeAdjustmentKind" AS ENUM ('recovery', 'payment', 'correction');

-- AlterTable
ALTER TABLE "tenant_template"."staff_members" ADD COLUMN "weekly_minutes" INTEGER;
ALTER TABLE "tenant_template"."staff_members" ADD CONSTRAINT "staff_members_weekly_minutes_check" CHECK ("weekly_minutes" IS NULL OR "weekly_minutes" BETWEEN 60 AND 5040);

-- CreateTable
CREATE TABLE "tenant_template"."work_time_settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "weekly_minutes" INTEGER NOT NULL,
    "night_start_minute" INTEGER NOT NULL,
    "night_end_minute" INTEGER NOT NULL,
    "weekend_days" "tenant_template"."WeekendDays" NOT NULL DEFAULT 'sunday',
    "counter_start_date" DATE NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "work_time_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "work_time_settings_values_check" CHECK (
        "weekly_minutes" BETWEEN 60 AND 5040
        AND "night_start_minute" BETWEEN 0 AND 1439
        AND "night_end_minute" BETWEEN 0 AND 1439
        AND "night_start_minute" <> "night_end_minute"
    )
);

CREATE TABLE "tenant_template"."public_holidays" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "public_holidays_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tenant_template"."time_adjustments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "tenant_template"."TimeAdjustmentKind" NOT NULL,
    "minutes" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "note" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ,

    CONSTRAINT "time_adjustments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "time_adjustments_minutes_check" CHECK ("minutes" <> 0 AND ("kind" = 'correction' OR "minutes" > 0)),
    CONSTRAINT "time_adjustments_cancelled_check" CHECK (("cancelled_by_id" IS NULL) = ("cancelled_at" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "work_time_settings_tenant_id_key" ON "tenant_template"."work_time_settings"("tenant_id");
CREATE UNIQUE INDEX "public_holidays_tenant_id_date_key" ON "tenant_template"."public_holidays"("tenant_id", "date");
CREATE INDEX "time_adjustments_tenant_id_user_id_idx" ON "tenant_template"."time_adjustments"("tenant_id", "user_id");
