import { describe, it } from "node:test";
import assert from "node:assert/strict";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import { COLUMNS, DATASET_IDS, EXPORT_LEVELS, PERSONAL_DATASETS } from "@/lib/analytics/catalog";

// Wording that would let an identifying field through by its name alone.
const FORBIDDEN = /name|ipp|nss|phone|email|address|birth|note|reason|summary|description|id$/i;

describe("export catalogue", () => {
  it("declares columns for every dataset and level", () => {
    for (const dataset of DATASET_IDS) {
      for (const level of EXPORT_LEVELS) assert.ok(COLUMNS[dataset][level].length > 0, `${dataset}/${level}`);
    }
  });

  it("names no identifying or free-text column", () => {
    for (const dataset of DATASET_IDS) {
      for (const level of EXPORT_LEVELS) {
        for (const column of COLUMNS[dataset][level]) assert.doesNotMatch(column, FORBIDDEN, `${dataset}/${level}/${column}`);
      }
    }
  });

  it("gives pseudonyms to detailed exports about people only", () => {
    for (const dataset of DATASET_IDS) {
      assert.equal(COLUMNS[dataset].detailed.includes("patient_pseudonym"), PERSONAL_DATASETS.has(dataset), dataset);
      assert.ok(!COLUMNS[dataset].aggregated.some((c) => c.endsWith("_pseudonym")), dataset);
    }
  });

  it("explains every dataset, level and column in both languages", () => {
    for (const [language, messages] of [["fr", fr], ["en", en]] as const) {
      const text = messages.analytics as { datasets: Record<string, unknown>; levels: Record<string, unknown>; columns: Record<string, string> };
      for (const dataset of DATASET_IDS) assert.ok(text.datasets[dataset], `${language}: dataset ${dataset}`);
      for (const level of EXPORT_LEVELS) assert.ok(text.levels[level], `${language}: level ${level}`);
      for (const dataset of DATASET_IDS) {
        for (const level of EXPORT_LEVELS) {
          for (const column of COLUMNS[dataset][level]) assert.ok(text.columns[column], `${language}: column ${column}`);
        }
      }
    }
  });
});
