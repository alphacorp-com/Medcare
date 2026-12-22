// Inventory of one depot: opening it lists every lot the books hold there, the counters enter what
// they found, and the validation (`validate` right) adjusts each counted lot to the counted
// quantity through the stock engine. A lot left uncounted is left untouched.
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { activeLocation, audit, LIST_LIMIT, lockStatus, ServicesError, TX_OPTIONS, type Actor } from "@/lib/logistics/services-core";
import type { CountEntries, CountOpenInput } from "@/lib/logistics/services-input";
import { countLot } from "@/lib/stock/movements";
import { toQuantity } from "@/lib/stock/quantity";

export async function openCount(actor: Actor, input: CountOpenInput) {
  let count: { id: string; number: string };
  try {
    count = await prisma.$transaction(async (tx) => {
      const location = await activeLocation(tx, actor.tenantId, input.locationId);
      if (!location.isTracked) throw new ServicesError("depot_not_tracked");
      if (await tx.stockCount.count({ where: { tenantId: actor.tenantId, locationId: location.id, status: "open" } })) throw new ServicesError("count_in_progress");
      const lots = await tx.stockLot.findMany({ where: { tenantId: actor.tenantId, locationId: location.id, quantity: { gt: 0 } }, select: { id: true, itemId: true, quantity: true } });
      if (lots.length === 0) throw new ServicesError("empty_depot");
      return tx.stockCount.create({
        data: {
          tenantId: actor.tenantId,
          number: await nextDocumentNumber(tx, actor.tenantId, "IV"),
          locationId: location.id,
          notes: input.notes,
          openedById: actor.userId,
          lines: { create: lots.map((lot) => ({ tenantId: actor.tenantId, itemId: lot.itemId, lotId: lot.id, expectedQuantity: lot.quantity })) },
        },
        select: { id: true, number: true },
      });
    }, TX_OPTIONS);
  } catch (error) {
    // Two simultaneous openings: the partial unique index lets only one through.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ServicesError("count_in_progress");
    throw error;
  }
  await audit(actor, "logistics.count.open", "StockCount", count.id, { number: count.number, locationId: input.locationId });
  return count;
}

// Enters (or clears) the counted quantity of lines of an open count.
export async function recordCounts(actor: Actor, countId: string, entries: CountEntries) {
  await prisma.$transaction(async (tx) => {
    if ((await lockStatus(tx, "stock_counts", actor.tenantId, countId)) !== "open") throw new ServicesError("invalid_status");
    for (const [index, entry] of entries.entries()) {
      const changed = await tx.stockCountLine.updateMany({ where: { id: entry.lineId, countId, tenantId: actor.tenantId }, data: { countedQuantity: entry.countedQuantity } });
      if (changed.count === 0) throw new ServicesError("count_line_not_found", index);
    }
  }, TX_OPTIONS);
}

export async function validateCount(actor: Actor, countId: string) {
  const result = await prisma.$transaction(async (tx) => {
    if ((await lockStatus(tx, "stock_counts", actor.tenantId, countId)) !== "open") throw new ServicesError("invalid_status");
    const count = await tx.stockCount.findUniqueOrThrow({ where: { id: countId }, select: { number: true } });
    const lines = await tx.stockCountLine.findMany({ where: { countId, tenantId: actor.tenantId, countedQuantity: { not: null } } });
    let adjustments = 0;
    // Fixed order of locking (by article) so two operations never wait for each other in a cycle.
    for (const line of lines.sort((a, b) => a.itemId.localeCompare(b.itemId))) {
      const movement = await countLot(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        itemId: line.itemId,
        lotId: line.lotId,
        countedQuantity: toQuantity(line.countedQuantity!),
        reason: `Inventaire ${count.number}`,
        sourceType: "stock_count",
        sourceId: countId,
      });
      if (movement) adjustments += 1;
    }
    await tx.stockCount.update({ where: { id: countId }, data: { status: "validated", closedById: actor.userId, closedAt: new Date() } });
    return { counted: lines.length, adjustments };
  }, TX_OPTIONS);
  await audit(actor, "logistics.count.validate", "StockCount", countId, result);
  return result;
}

export async function cancelCount(actor: Actor, countId: string) {
  if (!(await prisma.stockCount.count({ where: { id: countId, tenantId: actor.tenantId } }))) throw new ServicesError("count_not_found");
  const changed = await prisma.stockCount.updateMany({ where: { id: countId, tenantId: actor.tenantId, status: "open" }, data: { status: "cancelled", closedById: actor.userId, closedAt: new Date() } });
  if (changed.count === 0) throw new ServicesError("invalid_status");
  await audit(actor, "logistics.count.cancel", "StockCount", countId, {});
}

// ── Reading ─────────────────────────────────────────────────────────────────

export async function listCounts(tenantId: string) {
  const counts = await prisma.stockCount.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: { location: { select: { id: true, name: true } }, lines: { select: { countedQuantity: true } } },
  });
  return counts.map(({ lines, ...count }) => ({ ...count, lineCount: lines.length, countedCount: lines.filter((l) => l.countedQuantity !== null).length }));
}

// Each line carries the lot's quantity now (`currentQuantity`): when it differs from the quantity
// at opening, the depot moved while counting and the counters should look at that line again.
export async function getCount(tenantId: string, countId: string) {
  const count = await prisma.stockCount.findFirst({
    where: { id: countId, tenantId },
    include: {
      location: { select: { id: true, name: true } },
      lines: { include: { item: { select: { id: true, name: true, unit: true } }, lot: { select: { lotNumber: true, expiryDate: true, quantity: true } } } },
    },
  });
  if (!count) return null;
  return {
    ...count,
    lines: count.lines
      .map(({ lot, ...line }) => ({
        ...line,
        lotNumber: lot.lotNumber,
        expiryDate: lot.expiryDate,
        expectedQuantity: toQuantity(line.expectedQuantity),
        countedQuantity: line.countedQuantity === null ? null : toQuantity(line.countedQuantity),
        currentQuantity: toQuantity(lot.quantity),
      }))
      .sort((a, b) => a.item.name.localeCompare(b.item.name) || a.lotNumber.localeCompare(b.lotNumber)),
  };
}
