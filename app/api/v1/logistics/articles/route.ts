import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parsePagination } from "@/lib/pagination";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";
import { logisticsGuard } from "@/lib/logistics/guard";
import { ARTICLE_SELECT, parseArticle } from "@/lib/logistics/articles";
import { isArticleType, type ArticleTypeInput } from "@/lib/logistics/input";
import { centralDepotId } from "@/lib/logistics/depots";
import { ensureDefaultLocation } from "@/lib/stock/locations";
import { plainQuantities } from "@/lib/stock/quantity";

// ── GET /api/v1/logistics/articles?search=&page=&pageSize= ──────────────────
// The catalogue, for people who hold Logistics rights but not Pharmacy ones.
export async function GET(request: Request) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const { searchParams } = new URL(request.url);
    const { page, pageSize, skip, take } = parsePagination(searchParams);
    const search = searchParams.get("search")?.trim().slice(0, 100);
    const type = searchParams.get("type");
    if (type && type !== "none" && !isArticleType(type)) return NextResponse.json({ error: "invalid_article_type", code: "invalid_article_type", success: false }, { status: 400 });
    const where = {
      tenantId: guard.tenantId,
      isActive: true,
      // "none": the articles not classified yet.
      ...(type ? { articleType: type === "none" ? null : (type as ArticleTypeInput) } : {}),
      ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}),
    };
    const [data, total] = await Promise.all([
      prisma.medicationInventory.findMany({ where, orderBy: { name: "asc" }, skip, take, select: ARTICLE_SELECT }),
      prisma.medicationInventory.count({ where }),
    ]);
    return NextResponse.json({ data: data.map(plainQuantities), total, page, pageSize, centralDepotId: await centralDepotId(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/articles]", error);
    return NextResponse.json({ error: "Failed to fetch articles", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/articles ─────────────────────────────────────────
// Creates an article with an empty stock: quantities only arrive through a receipt. Its depot
// is the one chosen, else the central store.
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const { tenantId } = guard;
    const parsed = await parseArticle(tenantId, await request.json().catch(() => null), { partial: false });
    if (!parsed.ok) return parsed.response;

    const { name, ...fields } = parsed.value;
    const chosen = fields.storageLocationId ?? (await centralDepotId(tenantId));
    const article = await prisma.$transaction(async (tx) =>
      tx.medicationInventory.create({
        data: { tenantId, name: name!, ...fields, storageLocationId: chosen ?? (await ensureDefaultLocation(tx, tenantId)), stock: 0 },
        select: ARTICLE_SELECT,
      })
    );

    await recordAuditEvent({
      tenantId,
      actorId: guard.userId,
      actorType: "tenant_user",
      action: "logistics.article_create",
      resourceType: "medication_inventory",
      resourceId: article.id,
      payload: { name: article.name },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ data: plainQuantities(article), success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/logistics/articles]", error);
    return NextResponse.json({ error: "Failed to create article", success: false }, { status: 500 });
  }
}
