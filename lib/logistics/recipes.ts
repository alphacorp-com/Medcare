// Exam recipes (Logistics, Lot 6): what each laboratory exam consumes, taken out of the stock when
// a result is validated. The laboratory's validation never waits for the stock: a line the depot
// cannot cover is recorded as such (ExamConsumption "insufficient") and the storekeeper sees it.
import { ModuleStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { RecipeLineInput } from "@/lib/logistics/recipes-input";
import { audit, LIST_LIMIT, ServicesError, TX_OPTIONS, type Actor, type Tx } from "@/lib/logistics/services-core";
import { LOGISTICS_MODULE } from "@/lib/logistics/guard";
import { consumeStock, StockError } from "@/lib/stock/movements";

const LINE_SELECT = { id: true, quantity: true, item: { select: { id: true, name: true, unit: true } }, location: { select: { id: true, name: true } } } as const;

// The laboratory's active exams with their recipe (empty when none).
export async function listRecipes(tenantId: string) {
  const entries = await prisma.examCatalogEntry.findMany({
    where: { tenantId, isActive: true, examType: { domain: "laboratory" } },
    orderBy: [{ nameFr: "asc" }],
    select: { id: true, code: true, nameFr: true, recipeLines: { orderBy: { createdAt: "asc" }, select: LINE_SELECT } },
  });
  return entries.map((e) => ({ ...e, recipeLines: e.recipeLines.map((l) => ({ ...l, quantity: Number(l.quantity) })) }));
}

// Replaces the recipe of an exam. Articles and depots belong to the facility; a depot is tracked
// (an untracked one never holds stock to take from).
export async function saveRecipe(actor: Actor, catalogEntryId: string, lines: RecipeLineInput[]) {
  await prisma.$transaction(async (tx) => {
    const entry = await tx.examCatalogEntry.findFirst({ where: { id: catalogEntryId, tenantId: actor.tenantId, examType: { domain: "laboratory" } }, select: { id: true } });
    if (!entry) throw new ServicesError("catalog_entry_not_found");
    const items = await tx.medicationInventory.findMany({ where: { tenantId: actor.tenantId, id: { in: lines.map((l) => l.itemId) } }, select: { id: true } });
    const known = new Set(items.map((i) => i.id));
    const missing = lines.findIndex((l) => !known.has(l.itemId));
    if (missing >= 0) throw new ServicesError("article_not_found", missing);
    const locations = await tx.storageLocation.findMany({ where: { tenantId: actor.tenantId, isActive: true, id: { in: lines.map((l) => l.locationId) } }, select: { id: true, isTracked: true } });
    const byId = new Map(locations.map((l) => [l.id, l]));
    for (const [index, line] of lines.entries()) {
      const location = byId.get(line.locationId);
      if (!location) throw new ServicesError("location_not_found", index);
      if (!location.isTracked) throw new ServicesError("depot_not_tracked", index);
    }
    await tx.examRecipeLine.deleteMany({ where: { catalogEntryId, tenantId: actor.tenantId } });
    if (lines.length > 0) await tx.examRecipeLine.createMany({ data: lines.map((l) => ({ ...l, tenantId: actor.tenantId, catalogEntryId })) });
  }, TX_OPTIONS);
  await audit(actor, "logistics.recipe.save", "ExamCatalogEntry", catalogEntryId, { lines: lines.length });
}

// Called by the laboratory's validation, inside its transaction. Does nothing for an exam without a
// recipe or when the facility's licence no longer covers Logistics.
export async function consumeForResult(tx: Tx, input: { tenantId: string; userId: string; resultId: string; catalogEntryId: string; occurredAt: Date }) {
  const lines = await tx.examRecipeLine.findMany({ where: { tenantId: input.tenantId, catalogEntryId: input.catalogEntryId }, orderBy: { itemId: "asc" } });
  if (lines.length === 0) return;
  // The licence is read through the transaction (same rule as isModuleActiveForTenant).
  const licensed = await tx.tenantModule.findFirst({ where: { tenantId: input.tenantId, status: { in: [ModuleStatus.active, ModuleStatus.trial] }, module: { code: LOGISTICS_MODULE } }, select: { id: true } });
  if (!licensed) return;
  for (const line of lines) {
    const quantity = Number(line.quantity);
    let status: "consumed" | "insufficient" = "consumed";
    try {
      await consumeStock(tx, {
        tenantId: input.tenantId,
        userId: input.userId,
        itemId: line.itemId,
        quantity,
        type: "consumption",
        locationId: line.locationId,
        reason: "Examen de laboratoire",
        sourceType: "exam_result",
        sourceId: input.resultId,
        occurredAt: input.occurredAt,
      });
    } catch (error) {
      // Refused before anything was written: the transaction stays usable.
      if (!(error instanceof StockError) || error.code !== "insufficient_stock") throw error;
      status = "insufficient";
    }
    await tx.examConsumption.create({ data: { tenantId: input.tenantId, resultId: input.resultId, itemId: line.itemId, locationId: line.locationId, quantity, status } });
  }
}

// Recipe lines the stock could not cover, most recent first.
export async function shortfalls(tenantId: string) {
  const rows = await prisma.examConsumption.findMany({
    where: { tenantId, status: "insufficient" },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      quantity: true,
      createdAt: true,
      item: { select: { id: true, name: true, unit: true } },
      location: { select: { id: true, name: true } },
      result: { select: { request: { select: { examLabel: true } } } },
    },
  });
  return rows.map(({ result, quantity, ...row }) => ({ ...row, quantity: Number(quantity), exam: result.request.examLabel }));
}
