import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";
import { logisticsGuard } from "@/lib/logistics/guard";
import { ARTICLE_SELECT, parseArticle } from "@/lib/logistics/articles";
import { ensureDefaultLocation } from "@/lib/stock/locations";
import { plainQuantities } from "@/lib/stock/quantity";

// ── PATCH /api/v1/logistics/articles/:id ────────────────────────────────────
// Updates the article's logistics settings; the stock only changes through movements.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const { tenantId } = guard;
    const { id } = await params;
    const existing = await prisma.medicationInventory.findFirst({ where: { id, tenantId, isActive: true }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Article not found", success: false }, { status: 404 });

    const parsed = await parseArticle(tenantId, await request.json().catch(() => null), { partial: true });
    if (!parsed.ok) return parsed.response;

    const article = await prisma.$transaction(async (tx) =>
      tx.medicationInventory.update({
        where: { id: existing.id },
        data: {
          ...parsed.value,
          // An article always has a depot.
          ...(parsed.value.storageLocationId === null ? { storageLocationId: await ensureDefaultLocation(tx, tenantId) } : {}),
        },
        select: ARTICLE_SELECT,
      })
    );

    await recordAuditEvent({
      tenantId,
      actorId: guard.userId,
      actorType: "tenant_user",
      action: "logistics.article_update",
      resourceType: "medication_inventory",
      resourceId: article.id,
      payload: { name: article.name, changed: parsed.value },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ data: plainQuantities(article), success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/logistics/articles/[id]]", error);
    return NextResponse.json({ error: "Failed to update article", success: false }, { status: 500 });
  }
}
