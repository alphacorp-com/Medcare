// Safety rules of a transfusion (docs/adr/0009). Pure, unit-tested in compatibility.test.ts.
// They follow general transfusion practice and MUST be reviewed by the head of the blood bank
// against the national standards before the module is used on patients.

export const BLOOD_PRODUCTS = ["whole_blood", "red_cells", "plasma", "platelets"] as const;
export type BloodProduct = (typeof BLOOD_PRODUCTS)[number];

// Proposed when a bag is recorded; the expiry date printed on the bag is what is saved.
export const DEFAULT_SHELF_LIFE_DAYS: Record<BloodProduct, number> = { whole_blood: 35, red_cells: 42, plasma: 365, platelets: 5 };

export const DEROGATIONS = ["rh_mismatch", "emergency_unknown_group"] as const;
export type Derogation = (typeof DEROGATIONS)[number];

type Abo = "A" | "B" | "AB" | "O";
interface Group {
  abo: Abo;
  rhPositive: boolean;
}

export function parseGroup(value: string | null | undefined): Group | null {
  const match = /^(AB|A|B|O)([+-])$/.exec(value ?? "");
  return match ? { abo: match[1] as Abo, rhPositive: match[2] === "+" } : null;
}

// Recipients who can receive red cells of a given ABO group.
const RED_CELL_RECIPIENTS: Record<Abo, readonly Abo[]> = { O: ["O", "A", "B", "AB"], A: ["A", "AB"], B: ["B", "AB"], AB: ["AB"] };
// Recipients who can receive plasma of a given ABO group (the reverse table).
const PLASMA_RECIPIENTS: Record<Abo, readonly Abo[]> = { AB: ["O", "A", "B", "AB"], A: ["A", "O"], B: ["B", "O"], O: ["O"] };

export function aboCompatible(product: BloodProduct, bag: Abo, recipient: Abo): boolean {
  switch (product) {
    case "red_cells":
      return RED_CELL_RECIPIENTS[bag].includes(recipient);
    case "whole_blood":
      // Red cells and plasma together: same group only.
      return bag === recipient;
    case "plasma":
      return PLASMA_RECIPIENTS[bag].includes(recipient);
    case "platelets":
      // Same group preferred, another one accepted: not a refusal.
      return true;
  }
}

// The laboratory crossmatch is required for the products that carry red cells.
export const needsCrossmatch = (product: BloodProduct) => product === "whole_blood" || product === "red_cells";

// A bag is usable until the end of its expiry day (UTC, like the stored date).
export function isBagExpired(expiresAt: Date | null, at: Date): boolean {
  return expiresAt !== null && at.toISOString().slice(0, 10) > expiresAt.toISOString().slice(0, 10);
}

export type TransfusionRefusal =
  | "bag_group_missing"
  | "recipient_group_unknown"
  | "emergency_requires_o_negative_red_cells"
  | "abo_incompatible"
  | "rh_incompatible"
  | "crossmatch_required"
  | "crossmatch_incompatible";

export interface TransfusionCheck {
  product: BloodProduct;
  bagGroup: string | null;
  recipientId: string;
  recipientGroup: string | null;
  // Asked by the user; only kept when the situation needs it.
  derogation: Derogation | null;
  crossmatch: { patientId: string | null; result: string | null };
}

// Whether this bag may be transfused to this recipient. ABO incompatibility has no derogation.
export function checkTransfusion(check: TransfusionCheck): { ok: true; derogation: Derogation | null } | { ok: false; error: TransfusionRefusal } {
  const bag = parseGroup(check.bagGroup);
  if (!bag) return { ok: false, error: "bag_group_missing" };
  const recipient = parseGroup(check.recipientGroup);
  if (!recipient) {
    if (check.derogation !== "emergency_unknown_group") return { ok: false, error: "recipient_group_unknown" };
    // Vital emergency, group unknown: O negative red cells only, without waiting for the crossmatch.
    const universal = check.product === "red_cells" && bag.abo === "O" && !bag.rhPositive;
    return universal ? { ok: true, derogation: "emergency_unknown_group" } : { ok: false, error: "emergency_requires_o_negative_red_cells" };
  }
  if (!aboCompatible(check.product, bag.abo, recipient.abo)) return { ok: false, error: "abo_incompatible" };
  const rhMismatch = check.product !== "plasma" && bag.rhPositive && !recipient.rhPositive;
  if (rhMismatch && check.derogation !== "rh_mismatch") return { ok: false, error: "rh_incompatible" };
  if (needsCrossmatch(check.product)) {
    if (check.crossmatch.patientId !== check.recipientId || !check.crossmatch.result) return { ok: false, error: "crossmatch_required" };
    if (check.crossmatch.result !== "compatible") return { ok: false, error: "crossmatch_incompatible" };
  }
  return { ok: true, derogation: rhMismatch ? "rh_mismatch" : null };
}
