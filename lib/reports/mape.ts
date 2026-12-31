import { codeMatchesItems, parseIcd10Ranges } from "@/lib/diagnoses/icd10-ranges";

// Weekly epidemiological surveillance sheet (MAPE), counted from the coded diagnoses of one week
// (docs/adr/0025). Pure, unit-tested in mape.test.ts.
//
// Per disease (an active rubric of the "MAPE" section), counted in PATIENTS, so that a
// consultation followed by an admission the same week is one case:
//  - cases: patients with a "new case" diagnosis of the week, at consultation or at discharge;
//  - suspected: those of them whose diagnoses of that disease are all flagged "suspected";
//  - deaths: patients whose coded cause of death of the week is that disease.
// A diagnosis counts in every rubric that covers its code. A death counts in "deaths" only: it
// adds a case only if a new-case diagnosis was also recorded that week.

export interface MapeRubric {
  code: string;
  label: string;
  icd10Ranges: string;
  order: number;
  isActive: boolean;
}

export interface MapeDiagnosis {
  patientId: string;
  context: "consultation" | "discharge" | "death";
  icd10Code: string;
  isNewCase: boolean;
  isSuspected: boolean;
}

export interface MapeRow {
  code: string;
  label: string;
  icd10Ranges: string;
  cases: number;
  suspected: number;
  deaths: number;
}

export function buildMapeRows(rubrics: readonly MapeRubric[], diagnoses: readonly MapeDiagnosis[]): MapeRow[] {
  return [...rubrics]
    .filter((r) => r.isActive)
    .sort((a, b) => a.order - b.order)
    .map((rubric) => {
      const parsed = parseIcd10Ranges(rubric.icd10Ranges);
      const matching = parsed.ok ? diagnoses.filter((d) => codeMatchesItems(d.icd10Code, parsed.items)) : [];
      // Patient → true once one of their diagnoses of this disease is confirmed.
      const confirmedByPatient = new Map<string, boolean>();
      const deaths = new Set<string>();
      for (const d of matching) {
        if (d.context === "death") deaths.add(d.patientId);
        else if (d.isNewCase) confirmedByPatient.set(d.patientId, (confirmedByPatient.get(d.patientId) ?? false) || !d.isSuspected);
      }
      return {
        code: rubric.code,
        label: rubric.label,
        icd10Ranges: rubric.icd10Ranges,
        cases: confirmedByPatient.size,
        suspected: [...confirmedByPatient.values()].filter((confirmed) => !confirmed).length,
        deaths: deaths.size,
      };
    });
}
