-- Specialty forms (docs/adr/0012): templates defined by the facility's administrator, and the
-- forms filled from them during a stay. A filled form keeps a copy of the fields it was filled
-- with, so editing a template never changes past forms.
CREATE TABLE "tenant_template"."specialty_form_templates" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "department_id" UUID,
    "fields" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "specialty_form_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tenant_template"."specialty_form_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "template_name" VARCHAR(120) NOT NULL,
    "fields" JSONB NOT NULL,
    "values" JSONB NOT NULL,
    "author_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ,
    "voided_by_id" UUID,
    "void_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "specialty_form_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "specialty_form_templates_tenant_id_name_key" ON "tenant_template"."specialty_form_templates"("tenant_id", "name");
CREATE INDEX "specialty_form_entries_tenant_id_stay_id_idx" ON "tenant_template"."specialty_form_entries"("tenant_id", "stay_id");
CREATE INDEX "specialty_form_entries_patient_id_idx" ON "tenant_template"."specialty_form_entries"("patient_id");

ALTER TABLE "tenant_template"."specialty_form_entries" ADD CONSTRAINT "specialty_form_entries_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "tenant_template"."stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_template"."specialty_form_entries" ADD CONSTRAINT "specialty_form_entries_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "tenant_template"."specialty_form_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
