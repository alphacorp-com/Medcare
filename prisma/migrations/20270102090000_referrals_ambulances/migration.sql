-- Referrals and ambulances (docs/adr/0013). Additive only.
-- patient_referrals: a patient sent to (outgoing) or received from (incoming) another facility,
-- attached to the stay it ends or starts. ambulances + their dated status changes (the source of
-- the RMA3's "days the ambulance was not functional") and their trips.
CREATE TYPE "tenant_template"."PatientReferralDirection" AS ENUM ('incoming', 'outgoing');
CREATE TYPE "tenant_template"."ReferralTransportMode" AS ENUM ('facility_ambulance', 'other_ambulance', 'own_means');
CREATE TYPE "tenant_template"."AmbulanceStatus" AS ENUM ('in_service', 'broken', 'maintenance', 'retired');
CREATE TYPE "tenant_template"."AmbulanceTripPurpose" AS ENUM ('patient_referral', 'home_evacuation', 'other');

CREATE TABLE "tenant_template"."patient_referrals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "direction" "tenant_template"."PatientReferralDirection" NOT NULL,
    "facility_name" VARCHAR(150) NOT NULL,
    "reason" VARCHAR(500) NOT NULL DEFAULT '',
    "transport_mode" "tenant_template"."ReferralTransportMode",
    "patient_condition" VARCHAR(500),
    "referred_at" TIMESTAMPTZ NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "feedback_at" TIMESTAMPTZ,
    "feedback_summary" VARCHAR(2000),
    "feedback_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_referrals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tenant_template"."ambulances" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "plate" VARCHAR(20) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "status" "tenant_template"."AmbulanceStatus" NOT NULL DEFAULT 'in_service',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ambulances_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tenant_template"."ambulance_status_changes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "ambulance_id" UUID NOT NULL,
    "status" "tenant_template"."AmbulanceStatus" NOT NULL,
    "note" VARCHAR(255),
    "changed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changed_by_id" UUID NOT NULL,

    CONSTRAINT "ambulance_status_changes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tenant_template"."ambulance_trips" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "ambulance_id" UUID NOT NULL,
    "referral_id" UUID,
    "purpose" "tenant_template"."AmbulanceTripPurpose" NOT NULL,
    "origin" VARCHAR(150) NOT NULL,
    "destination" VARCHAR(150) NOT NULL,
    "driver_name" VARCHAR(120) NOT NULL,
    "attendant_name" VARCHAR(120),
    "departed_at" TIMESTAMPTZ NOT NULL,
    "odometer_start" INTEGER NOT NULL,
    "returned_at" TIMESTAMPTZ,
    "odometer_end" INTEGER,
    "notes" VARCHAR(500),
    "recorded_by_id" UUID NOT NULL,
    "closed_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ,
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ambulance_trips_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "patient_referrals_stay_id_direction_key" ON "tenant_template"."patient_referrals"("stay_id", "direction");
CREATE INDEX "patient_referrals_tenant_id_direction_referred_at_idx" ON "tenant_template"."patient_referrals"("tenant_id", "direction", "referred_at");
CREATE INDEX "patient_referrals_patient_id_idx" ON "tenant_template"."patient_referrals"("patient_id");
CREATE UNIQUE INDEX "ambulances_tenant_id_plate_key" ON "tenant_template"."ambulances"("tenant_id", "plate");
CREATE INDEX "ambulance_status_changes_tenant_id_changed_at_idx" ON "tenant_template"."ambulance_status_changes"("tenant_id", "changed_at");
CREATE INDEX "ambulance_status_changes_ambulance_id_idx" ON "tenant_template"."ambulance_status_changes"("ambulance_id");
CREATE INDEX "ambulance_trips_tenant_id_departed_at_idx" ON "tenant_template"."ambulance_trips"("tenant_id", "departed_at");
CREATE INDEX "ambulance_trips_ambulance_id_idx" ON "tenant_template"."ambulance_trips"("ambulance_id");
CREATE INDEX "ambulance_trips_referral_id_idx" ON "tenant_template"."ambulance_trips"("referral_id");

ALTER TABLE "tenant_template"."patient_referrals" ADD CONSTRAINT "patient_referrals_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "tenant_template"."stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."ambulance_status_changes" ADD CONSTRAINT "ambulance_status_changes_ambulance_id_fkey" FOREIGN KEY ("ambulance_id") REFERENCES "tenant_template"."ambulances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."ambulance_trips" ADD CONSTRAINT "ambulance_trips_ambulance_id_fkey" FOREIGN KEY ("ambulance_id") REFERENCES "tenant_template"."ambulances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."ambulance_trips" ADD CONSTRAINT "ambulance_trips_referral_id_fkey" FOREIGN KEY ("referral_id") REFERENCES "tenant_template"."patient_referrals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
