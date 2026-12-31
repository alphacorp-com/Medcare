-- External exams (docs/adr/0016). Additive only.
-- An exam asked by a prescriber outside the facility: who prescribed it and where from.
-- external_prescriber is set for an external exam and NULL for every other one.
ALTER TABLE "tenant_template"."exam_requests"
  ADD COLUMN "external_prescriber" VARCHAR(150),
  ADD COLUMN "external_facility" VARCHAR(150);
