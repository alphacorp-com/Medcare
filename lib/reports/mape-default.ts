// Default list of the weekly epidemiological surveillance sheet (MAPE: maladies à potentiel
// épidémique), used to seed each tenant's editable Rma3DiagnosisRubric rows of the "MAPE"
// section (Settings > correspondance CIM-10). See docs/adr/0025.
//
// PROPOSAL TO BE VALIDATED WITH THE HEALTH DISTRICT. The Cameroonian sheet in force could not
// be obtained: the rows are the epidemic-prone diseases of the WHO regional form (IDSR
// technical guidelines, annex 2D, "fiche de notification récapitulative hebdomadaire"), plus
// mpox, followed by the country's epidemiological bulletins. The facility aligns labels, codes
// and order on the sheet its district hands out, and uses the free rows for what is missing.
//
// The shipped ICD-10 catalog only holds 3-character categories: chikungunya (A92.0) is mapped to
// the whole A92 category, and its label says so.

export const MAPE_SECTION = "MAPE";
export const MAPE_SECTION_TITLE = "Surveillance épidémiologique hebdomadaire";

type Entry = [label: string, ranges: string];

const DISEASES: Entry[] = [
  ["Choléra", "A00"],
  ["Diarrhée sanglante (shigellose)", "A03"],
  ["Fièvre typhoïde", "A01"],
  ["Méningite", "A39, G00"],
  ["Rougeole", "B05"],
  ["Fièvre jaune", "A95"],
  ["Poliomyélite aiguë (paralysie flasque aiguë)", "A80"],
  ["Tétanos néonatal", "A33"],
  ["Rage", "A82"],
  ["Fièvres hémorragiques virales", "A96, A98, A99"],
  ["Dengue", "A90, A91"],
  ["Chikungunya et autres fièvres virales transmises par les moustiques (A92)", "A92"],
  ["Charbon (anthrax)", "A22"],
  ["Peste", "A20"],
  ["Mpox (variole simienne)", "B04"],
  ["Variole", "B03"],
  ["Syndrome grippal", "J09-J11"],
  ["Infection respiratoire aiguë sévère (pneumonie)", "J12-J18"],
  ["Hépatite virale aiguë", "B15-B17"],
  ["Paludisme", "B50-B54"],
];

// Inactive rows without codes, for the diseases of the official sheet that are not listed above:
// the settings can edit a row, not create one.
const FREE_ROWS = 5;

export interface DefaultMapeRubric {
  section: typeof MAPE_SECTION;
  code: string;
  label: string;
  icd10Ranges: string;
  order: number;
  isActive: boolean;
}

// The "RMA3-" prefix is the code format of the shared rubric table, not a link to the RMA 3.
const code = (index: number) => `RMA3-${MAPE_SECTION}-${String(index + 1).padStart(3, "0")}`;

export const DEFAULT_MAPE_RUBRICS: readonly DefaultMapeRubric[] = [
  ...DISEASES.map(([label, icd10Ranges], index) => ({ section: MAPE_SECTION, code: code(index), label, icd10Ranges, order: index + 1, isActive: true }) as const),
  ...Array.from({ length: FREE_ROWS }, (_, i) => {
    const index = DISEASES.length + i;
    return { section: MAPE_SECTION, code: code(index), label: `Ligne libre ${i + 1} (à renommer)`, icd10Ranges: "", order: index + 1, isActive: false } as const;
  }),
];
