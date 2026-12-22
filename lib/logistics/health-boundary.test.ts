// The Logistics module does not touch the health fields of an article (vaccine antigen, RMA3
// category and treatment, doses per unit, open-vial hours): they belong to the pharmacy and the
// vaccination programme (docs/adr/0004). The columns still live in the shared inventory table, so
// this test keeps the boundary from eroding: it fails when Logistics code names one of them.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { ARTICLE_SELECT } from "./articles";
import { pickArticleFields } from "./input";

const HEALTH_FIELDS = ["vaccineAntigenCode", "rma3Category", "rma3Treatment", "dosesPerUnit", "openVialHours", "vaccine_antigen_code", "rma3_category", "rma3_treatment", "doses_per_unit", "open_vial_hours"];
const LOGISTICS_DIRS = ["lib/logistics", "app/api/v1/logistics", "app/api/public/v1", "app/[locale]/(dashboard)/(guarded)/logistics"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

describe("health fields stay out of Logistics", () => {
  it("no Logistics source file names one of them", () => {
    const offenders = LOGISTICS_DIRS.flatMap(sources).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return HEALTH_FIELDS.filter((field) => text.includes(field)).map((field) => `${file}: ${field}`);
    });
    assert.deepEqual(offenders, []);
  });

  it("the article as Logistics reads it carries none, and what it accepts drops them", () => {
    for (const field of HEALTH_FIELDS) assert.equal(field in ARTICLE_SELECT, false, field);
    const sent = Object.fromEntries(HEALTH_FIELDS.map((f) => [f, "x"]));
    assert.deepEqual(pickArticleFields({ name: "Gant", ...sent }), { name: "Gant" });
  });
});
