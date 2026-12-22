// Internal requests: a service asks the store for articles, the storekeeper approves (possibly
// less) then serves. Serving moves the stock through the stock engine (lib/stock/movements.ts),
// in the same transaction as the request's status, so both commit together or not at all.
import prisma from "@/lib/prisma";
import { nextDocumentNumber } from "@/lib/logistics/numbering";
import { activeLocation, assertArticles, audit, centralStore, LIST_LIMIT, lockStatus, ServicesError, TX_OPTIONS, type Actor, type Tx } from "@/lib/logistics/services-core";
import type { InternalRequestInput, LineQuantities } from "@/lib/logistics/services-input";
import { consumeStock, transferFefo } from "@/lib/stock/movements";
import { toQuantity } from "@/lib/stock/quantity";

const SOURCE_TYPE = "internal_request";

export async function createInternalRequest(actor: Actor, input: InternalRequestInput) {
  const request = await prisma.$transaction(async (tx) => {
    const to = await activeLocation(tx, actor.tenantId, input.toLocationId);
    const from = input.fromLocationId ? await activeLocation(tx, actor.tenantId, input.fromLocationId) : await centralStore(tx, actor.tenantId);
    if (from.id === to.id) throw new ServicesError("location_not_found");
    await assertArticles(tx, actor.tenantId, input.lines.map((l) => l.itemId));
    return tx.internalRequest.create({
      data: {
        tenantId: actor.tenantId,
        number: await nextDocumentNumber(tx, actor.tenantId, "DI"),
        fromLocationId: from.id,
        toLocationId: to.id,
        notes: input.notes,
        requestedById: actor.userId,
        lines: { create: input.lines.map((l) => ({ tenantId: actor.tenantId, itemId: l.itemId, quantity: l.quantity })) },
      },
      select: { id: true, number: true },
    });
  }, TX_OPTIONS);
  await audit(actor, "logistics.request.create", "InternalRequest", request.id, { number: request.number, lines: input.lines.length });
  return request;
}

// The answer (approved or served quantities) must cover every line of the request exactly once.
async function matchLines(tx: Tx, tenantId: string, requestId: string, answers: LineQuantities) {
  const lines = await tx.internalRequestLine.findMany({ where: { requestId, tenantId }, orderBy: { id: "asc" } });
  const byId = new Map(lines.map((l) => [l.id, l]));
  const matched = answers.map((answer, index) => {
    const line = byId.get(answer.lineId);
    if (!line) throw new ServicesError("line_mismatch", index);
    return { line, quantity: answer.quantity, index };
  });
  if (matched.length !== lines.length) throw new ServicesError("line_mismatch");
  return matched;
}

// Approval has its own right (`validate`; the route checks it). The approver may grant less than
// asked, or nothing on a line. Approving one's own request is allowed and traced in the audit row.
export async function approveInternalRequest(actor: Actor, requestId: string, answers: LineQuantities) {
  const requestedById = await prisma.$transaction(async (tx) => {
    if ((await lockStatus(tx, "internal_requests", actor.tenantId, requestId)) !== "submitted") throw new ServicesError("invalid_status");
    const matched = await matchLines(tx, actor.tenantId, requestId, answers);
    for (const { line, quantity, index } of matched) {
      if (quantity > toQuantity(line.quantity)) throw new ServicesError("over_approval", index);
    }
    if (matched.every((m) => m.quantity === 0)) throw new ServicesError("nothing_approved");
    for (const { line, quantity } of matched) {
      await tx.internalRequestLine.update({ where: { id: line.id }, data: { approvedQuantity: quantity } });
    }
    const request = await tx.internalRequest.update({ where: { id: requestId }, data: { status: "approved", decidedById: actor.userId, decidedAt: new Date() }, select: { requestedById: true } });
    return request.requestedById;
  }, TX_OPTIONS);
  await audit(actor, "logistics.request.approve", "InternalRequest", requestId, { requestedById, selfApproved: requestedById === actor.userId });
}

export async function rejectInternalRequest(actor: Actor, requestId: string, reason: string) {
  await assertExists(actor.tenantId, requestId);
  const changed = await prisma.internalRequest.updateMany({
    where: { id: requestId, tenantId: actor.tenantId, status: "submitted" },
    data: { status: "rejected", decidedById: actor.userId, decidedAt: new Date(), decisionNote: reason },
  });
  if (changed.count === 0) throw new ServicesError("invalid_status");
  await audit(actor, "logistics.request.reject", "InternalRequest", requestId, { reason });
}

// The requester withdraws a request that was not served yet.
export async function cancelInternalRequest(actor: Actor, requestId: string, reason: string) {
  const request = await prisma.internalRequest.findFirst({ where: { id: requestId, tenantId: actor.tenantId }, select: { requestedById: true } });
  if (!request) throw new ServicesError("request_not_found");
  if (request.requestedById !== actor.userId) throw new ServicesError("not_requester");
  const changed = await prisma.internalRequest.updateMany({
    where: { id: requestId, tenantId: actor.tenantId, status: { in: ["submitted", "approved"] } },
    data: { status: "cancelled", decisionNote: reason },
  });
  if (changed.count === 0) throw new ServicesError("invalid_status");
  await audit(actor, "logistics.request.cancel", "InternalRequest", requestId, { reason });
}

// Serves an approved request, all lines or none: if the store cannot cover one line the whole
// serve is refused (StockError carrying the article and what is available) and nothing moves.
// A service depot that is tracked receives the stock (transfer); an untracked one does not keep
// it, so it leaves the facility's stock as consumption.
export async function serveInternalRequest(actor: Actor, requestId: string, answers: LineQuantities) {
  const served = await prisma.$transaction(async (tx) => {
    if ((await lockStatus(tx, "internal_requests", actor.tenantId, requestId)) !== "approved") throw new ServicesError("invalid_status");
    const request = await tx.internalRequest.findUniqueOrThrow({ where: { id: requestId }, include: { toLocation: { select: { isTracked: true } } } });
    const matched = await matchLines(tx, actor.tenantId, requestId, answers);
    for (const { line, quantity, index } of matched) {
      if (quantity > toQuantity(line.approvedQuantity ?? 0)) throw new ServicesError("over_serving", index);
    }
    if (matched.every((m) => m.quantity === 0)) throw new ServicesError("nothing_served");

    const now = new Date();
    // Fixed order of locking (by article) so two serves never wait for each other in a cycle.
    for (const { line, quantity } of [...matched].sort((a, b) => a.line.itemId.localeCompare(b.line.itemId))) {
      if (quantity === 0) continue;
      const common = { tenantId: actor.tenantId, userId: actor.userId, itemId: line.itemId, quantity, occurredAt: now, reason: request.number, sourceType: SOURCE_TYPE, sourceId: requestId };
      if (request.toLocation.isTracked) await transferFefo(tx, { ...common, fromLocationId: request.fromLocationId, toLocationId: request.toLocationId });
      else await consumeStock(tx, { ...common, type: "consumption", locationId: request.fromLocationId });
    }
    for (const { line, quantity } of matched) {
      await tx.internalRequestLine.update({ where: { id: line.id }, data: { servedQuantity: quantity } });
    }
    await tx.internalRequest.update({ where: { id: requestId }, data: { status: "served", servedById: actor.userId, servedAt: now } });
    return { units: matched.reduce((sum, m) => sum + m.quantity, 0), tracked: request.toLocation.isTracked };
  }, TX_OPTIONS);
  await audit(actor, "logistics.request.serve", "InternalRequest", requestId, served);
}

async function assertExists(tenantId: string, requestId: string) {
  if (!(await prisma.internalRequest.count({ where: { id: requestId, tenantId } }))) throw new ServicesError("request_not_found");
}

// ── Reading ─────────────────────────────────────────────────────────────────

export async function listInternalRequests(tenantId: string, filter: { status?: string }) {
  const requests = await prisma.internalRequest.findMany({
    where: { tenantId, ...(filter.status ? { status: filter.status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: { fromLocation: { select: { id: true, name: true } }, toLocation: { select: { id: true, name: true } }, lines: { select: { id: true } } },
  });
  return requests.map(({ lines, ...request }) => ({ ...request, lineCount: lines.length }));
}

export async function getInternalRequest(tenantId: string, requestId: string) {
  const request = await prisma.internalRequest.findFirst({
    where: { id: requestId, tenantId },
    include: {
      fromLocation: { select: { id: true, name: true } },
      toLocation: { select: { id: true, name: true, isTracked: true } },
      lines: { orderBy: { id: "asc" }, include: { item: { select: { id: true, name: true, unit: true } } } },
    },
  });
  if (!request) return null;
  return {
    ...request,
    lines: request.lines.map((line) => ({
      ...line,
      quantity: toQuantity(line.quantity),
      approvedQuantity: line.approvedQuantity === null ? null : toQuantity(line.approvedQuantity),
      servedQuantity: toQuantity(line.servedQuantity),
    })),
  };
}
