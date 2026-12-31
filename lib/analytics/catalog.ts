// What can be exported, and under which column names. No server dependency: the screen
// imports this file to show the data dictionary, the server to build the tables
// (datasets.ts), so the two cannot disagree.

export const DATASET_IDS = ["activity", "morbidity", "billing", "consumption"] as const;
export type DatasetId = (typeof DATASET_IDS)[number];

export const EXPORT_LEVELS = ["aggregated", "detailed"] as const;
export type ExportLevel = (typeof EXPORT_LEVELS)[number];

// Datasets about people: pseudonyms, age bands and small-cell suppression apply. The
// consumption dataset is about articles and has none of them.
export const PERSONAL_DATASETS: ReadonlySet<DatasetId> = new Set(["activity", "morbidity", "billing"]);

// Headers are stable English identifiers (a partner's scripts depend on them); the screen
// explains each one in the user's language.
export const COLUMNS: Record<DatasetId, Record<ExportLevel, readonly string[]>> = {
  activity: {
    aggregated: ["month", "stay_type", "age_band", "sex", "stays"],
    detailed: ["month", "patient_pseudonym", "stay_pseudonym", "stay_type", "outcome", "department", "age_band", "sex", "length_of_stay_days"],
  },
  morbidity: {
    aggregated: ["month", "icd10_code", "icd10_label", "age_band", "sex", "diagnoses"],
    detailed: ["month", "patient_pseudonym", "stay_pseudonym", "icd10_code", "icd10_label", "context", "kind", "new_case", "suspected", "age_band", "sex"],
  },
  billing: {
    aggregated: ["month", "act_kind", "age_band", "sex", "lines", "amount", "payer_amount", "exemption_amount", "patient_amount"],
    detailed: ["month", "patient_pseudonym", "stay_pseudonym", "act_kind", "amount", "payer_amount", "exemption_amount", "patient_amount", "age_band", "sex"],
  },
  consumption: {
    aggregated: ["month", "article", "category", "article_type", "unit", "movement_type", "movements", "quantity"],
    detailed: ["month", "article", "category", "article_type", "unit", "movement_type", "quantity"],
  },
};
