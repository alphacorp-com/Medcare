// Validation of an exam recipe: the articles one exam consumes. Pure, unit-tested in
// recipes-input.test.ts.
import { fail, type Result } from "@/lib/logistics/purchasing-input";
import { quantity, uuid } from "@/lib/stock/input";

export const MAX_RECIPE_LINES = 30;

export interface RecipeLineInput {
  itemId: string;
  locationId: string;
  quantity: number;
}

// The whole recipe of the exam, replacing the previous one. An empty list removes the recipe.
export function parseRecipe(body: Record<string, unknown>): Result<RecipeLineInput[]> {
  if (!Array.isArray(body.lines)) return fail("invalid_lines");
  if (body.lines.length > MAX_RECIPE_LINES) return fail("too_many_lines");
  const lines: RecipeLineInput[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of body.lines.entries()) {
    const line = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    if (!line) return fail("invalid_line", index);
    const itemId = uuid(line.itemId);
    if (!itemId) return fail("invalid_article", index);
    const locationId = uuid(line.locationId);
    if (!locationId) return fail("invalid_location", index);
    const qty = quantity(line.quantity);
    if (qty === null) return fail("invalid_quantity", index);
    if (seen.has(itemId)) return fail("duplicate_line", index);
    seen.add(itemId);
    lines.push({ itemId, locationId, quantity: qty });
  }
  return { ok: true, value: lines };
}
