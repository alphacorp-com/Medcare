// Reorder proposals: the articles of a supplier that are at or under their threshold, with a
// quantity that brings the stock back to REORDER_TARGET_FACTOR times the threshold. What is
// already on an approved order and not yet received counts as stock to come, so the same
// shortage is not ordered twice. A proposal only fills a draft form: the buyer edits it.
import prisma from "@/lib/prisma";
import { toQuantity } from "@/lib/stock/quantity";

export const REORDER_TARGET_FACTOR = 2;

// In stock units, whole units only (quantities are entered as integers: ADR 0002).
export function suggestedQuantity(stock: number, threshold: number, onOrder: number): number {
  if (threshold <= 0 || stock > threshold) return 0;
  return Math.max(0, Math.ceil(threshold * REORDER_TARGET_FACTOR - stock - onOrder));
}

export async function reorderProposals(tenantId: string, supplierId: string) {
  const items = await prisma.medicationInventory.findMany({
    where: { tenantId, isActive: true, supplierId, threshold: { gt: 0 } },
    select: { id: true, name: true, unit: true, stock: true, threshold: true },
    orderBy: { name: "asc" },
  });
  const low = items.filter((item) => toQuantity(item.stock) <= toQuantity(item.threshold));
  if (low.length === 0) return [];
  const pending = await prisma.purchaseOrderLine.findMany({
    where: { tenantId, itemId: { in: low.map((item) => item.id) }, order: { status: { in: ["approved", "partially_received"] } } },
    select: { itemId: true, quantity: true, unitsPerPackage: true, receivedUnits: true },
  });
  const onOrder = new Map<string, number>();
  for (const line of pending) {
    const left = Math.max(0, toQuantity(line.quantity) * toQuantity(line.unitsPerPackage) - toQuantity(line.receivedUnits));
    onOrder.set(line.itemId, (onOrder.get(line.itemId) ?? 0) + left);
  }
  return low
    .map((item) => {
      const stock = toQuantity(item.stock);
      const threshold = toQuantity(item.threshold);
      const coming = onOrder.get(item.id) ?? 0;
      return { itemId: item.id, name: item.name, unit: item.unit, stock, threshold, onOrder: coming, quantity: suggestedQuantity(stock, threshold, coming) };
    })
    .filter((proposal) => proposal.quantity > 0);
}
