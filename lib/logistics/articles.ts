import { NextResponse } from "next/server";
import { parseArticleType, pickArticleFields, type ArticleTypeInput } from "@/lib/logistics/input";
import { parseItemFields } from "@/lib/stock/input";
import { checkItemReferences } from "@/lib/stock/item-references";

// The article as Logistics sees it: no sale price, no health fields.
export const ARTICLE_SELECT = {
  id: true,
  name: true,
  manufacturer: true,
  category: true,
  articleType: true,
  unit: true,
  stock: true,
  threshold: true,
  storageLocationId: true,
  supplierId: true,
} as const;

// Validates an article form: allowed fields only, same rules as the pharmacy's, references of
// this facility. `partial` for an update.
export async function parseArticle(tenantId: string, body: unknown, { partial }: { partial: boolean }) {
  const refuse = (code: string) => ({ ok: false as const, response: NextResponse.json({ error: code, code, success: false }, { status: 400 }) });
  if (!body || typeof body !== "object") return refuse("invalid_field");
  const parsed = parseItemFields(pickArticleFields(body as Record<string, unknown>), { partial });
  if (!parsed.ok) return refuse(parsed.error);
  const articleType = parseArticleType((body as Record<string, unknown>).articleType);
  if (articleType === "invalid") return refuse("invalid_article_type");
  // A creation fills every field: keep the health ones at their database defaults.
  const picked = partial ? parsed.value : (pickArticleFields(parsed.value as Record<string, unknown>) as typeof parsed.value);
  const value: typeof picked & { articleType?: ArticleTypeInput | null } = articleType === undefined ? picked : { ...picked, articleType };
  const referenceError = await checkItemReferences(tenantId, value);
  if (referenceError) return refuse(referenceError);
  return { ok: true as const, value };
}
