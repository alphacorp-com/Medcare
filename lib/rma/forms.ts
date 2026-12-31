// The monthly entry form of each RMA: the "RMA form" screen shows the one of the RMA chosen for the
// month (docs/adr/0006). Pure, unit-tested in forms.test.ts.
//
// Only the RMA 3 form exists. To add one: write its catalog from the official MINSANTE form, put it
// here, then add the type to AVAILABLE_RMA_TYPES (facility.ts); the test keeps the two in step.

import { RMA3_MANUAL_SECTIONS, type Rma3ManualSection } from "@/lib/rma3-manual/catalog";
import type { RmaAssignment, RmaType } from "./facility";

const MANUAL_FORMS: Readonly<Record<RmaType, readonly Rma3ManualSection[] | null>> = {
  rma1: null,
  rma2: null,
  rma3: RMA3_MANUAL_SECTIONS,
};

export interface ManualForm {
  // Null when no RMA is chosen for the month.
  rmaType: RmaType | null;
  // Null when MedCare has no form for that RMA: nothing can be entered.
  sections: readonly Rma3ManualSection[] | null;
}

// The form of a month. Without a choice the RMA 3 form stays shown, as before the choice existed
// (the screen warns, and nothing leaves for DHIS2).
export function manualFormFor(assignment: Pick<RmaAssignment, "rmaType"> | null): ManualForm {
  if (!assignment) return { rmaType: null, sections: RMA3_MANUAL_SECTIONS };
  return { rmaType: assignment.rmaType, sections: MANUAL_FORMS[assignment.rmaType] };
}
