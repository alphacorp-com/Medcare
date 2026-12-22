// Consumption declarations: a service states what it used from its own tracked depot. Each line
// leaves the stock first-expiry-first-out as "consumption" movements pointing back to the
// declaration, all in one transaction with it.
import prisma from "@/lib/prisma";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { activeLocation, assertArticles, audit, LIST_LIMIT, ServicesError, TX_OPTIONS, type Actor } from "@/lib/logistics/services-core";
import type { ConsumptionInput } from "@/lib/logistics/services-input";
import { consumeStock } from "@/lib/stock/movements";
import { toQuantity } from "@/lib/stock/quantity";

// Only a tracked service depot can be declared against: an untracked depot's stock was consumed
// when it left the store, and the central store's exits are requests, losses and adjustments.
export async function declareConsumption(actor: Actor, input: ConsumptionInput) {
  const declaration = await prisma.$transaction(async (tx) => {
    const location = await activeLocation(tx, actor.tenantId, input.locationId);
    if (location.isCentral) throw new ServicesError("central_depot_forbidden");
    if (!location.isTracked) throw new ServicesError("depot_not_tracked");
    await assertArticles(tx, actor.tenantId, input.lines.map((l) => l.itemId));
    const created = await tx.consumptionDeclaration.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "CO", input.consumedAt),
        locationId: location.id,
        consumedAt: input.consumedAt,
        reason: input.reason,
        recordedById: actor.userId,
        lines: { create: input.lines.map((l) => ({ tenantId: actor.tenantId, itemId: l.itemId, quantity: l.quantity })) },
      },
      select: { id: true, number: true },
    });
    // Fixed order of locking (by article) so two declarations never wait for each other in a cycle.
    for (const line of [...input.lines].sort((a, b) => a.itemId.localeCompare(b.itemId))) {
      await consumeStock(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        itemId: line.itemId,
        quantity: line.quantity,
        type: "consumption",
        locationId: location.id,
        reason: input.reason ?? created.number,
        occurredAt: input.consumedAt,
        sourceType: "consumption_declaration",
        sourceId: created.id,
      });
    }
    return created;
  }, TX_OPTIONS);
  await audit(actor, "logistics.consumption.declare", "ConsumptionDeclaration", declaration.id, { number: declaration.number, locationId: input.locationId, lines: input.lines.length });
  return declaration;
}

export async function listConsumptions(tenantId: string) {
  const declarations = await prisma.consumptionDeclaration.findMany({
    where: { tenantId },
    orderBy: { consumedAt: "desc" },
    take: LIST_LIMIT,
    include: { location: { select: { id: true, name: true } }, lines: { select: { id: true } } },
  });
  return declarations.map(({ lines, ...declaration }) => ({ ...declaration, lineCount: lines.length }));
}

export async function getConsumption(tenantId: string, declarationId: string) {
  const declaration = await prisma.consumptionDeclaration.findFirst({
    where: { id: declarationId, tenantId },
    include: { location: { select: { id: true, name: true } }, lines: { orderBy: { id: "asc" }, include: { item: { select: { id: true, name: true, unit: true } } } } },
  });
  if (!declaration) return null;
  return { ...declaration, lines: declaration.lines.map((line) => ({ ...line, quantity: toQuantity(line.quantity) })) };
}
