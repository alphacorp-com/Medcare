// Validation of the Logistics forms. Pure, unit-tested in input.test.ts.
import { roundQuantity } from "@/lib/stock/quantity";

const MAX_NAME = 60;
export const MAX_UNITS_PER_PACKAGE = 1_000_000;

export interface PackagingInput {
  name: string;
  unitsPerPackage: number;
}

export type PackagingError = "invalid_name" | "invalid_units_per_package";

// A packaging groups at least two stock units (one unit is the stock unit itself). Whole units
// only, like every quantity entered today (docs/adr/0002).
export function parsePackaging(body: Record<string, unknown>): { ok: true; value: PackagingInput } | { ok: false; error: PackagingError } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > MAX_NAME) return { ok: false, error: "invalid_name" };
  const units = typeof body.unitsPerPackage === "string" && body.unitsPerPackage.trim() !== "" ? Number(body.unitsPerPackage) : body.unitsPerPackage;
  if (typeof units !== "number" || !Number.isInteger(units) || units < 2 || units > MAX_UNITS_PER_PACKAGE) {
    return { ok: false, error: "invalid_units_per_package" };
  }
  return { ok: true, value: { name, unitsPerPackage: units } };
}

// Packages received or ordered, in the article's stock unit.
export const toStockUnits = (packages: number, unitsPerPackage: number): number => roundQuantity(packages * unitsPerPackage);

export interface DepotRole {
  isCentral: boolean;
  isTracked: boolean;
}

export type DepotRoleError = "invalid_depot_role" | "central_depot_is_tracked";

// The central store receives deliveries and supplies the others, so its stock is always counted.
export function parseDepotRole(body: Record<string, unknown>, current: DepotRole): { ok: true; value: DepotRole } | { ok: false; error: DepotRoleError } {
  for (const key of ["isCentral", "isTracked"] as const) {
    if (body[key] !== undefined && typeof body[key] !== "boolean") return { ok: false, error: "invalid_depot_role" };
  }
  const isCentral = (body.isCentral as boolean | undefined) ?? current.isCentral;
  const isTracked = (body.isTracked as boolean | undefined) ?? (isCentral ? true : current.isTracked);
  if (isCentral && !isTracked) return { ok: false, error: "central_depot_is_tracked" };
  return { ok: true, value: { isCentral, isTracked } };
}

// Kinds of article (docs/glossaire). Durable equipment is not one: it has its own registry.
export const ARTICLE_TYPES = ["medication", "consumable", "reagent", "supply"] as const;
export type ArticleTypeInput = (typeof ARTICLE_TYPES)[number];

export const isArticleType = (value: unknown): value is ArticleTypeInput => (ARTICLE_TYPES as readonly unknown[]).includes(value);

// The type sent with an article form: undefined when absent (an update leaves it alone), null to
// unclassify, a type, or "invalid".
export function parseArticleType(value: unknown): ArticleTypeInput | null | undefined | "invalid" {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return isArticleType(value) ? value : "invalid";
}

// What Logistics may set on an article. Sale price and health fields (vaccine, RMA3) stay with
// the pharmacy (docs/adr/0004): anything else sent by the browser is dropped.
export const LOGISTICS_ARTICLE_FIELDS = ["name", "manufacturer", "category", "unit", "threshold", "storageLocationId", "supplierId"] as const;

export function pickArticleFields(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(LOGISTICS_ARTICLE_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
}
