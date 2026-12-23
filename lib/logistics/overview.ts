// What the Logistics landing page shows: counters of what needs attention, each one opening the
// list that holds it. Read only, scoped to one facility. The approval counters are only computed
// for a caller holding `validate` (they are a to-do list for approvers).
import prisma from "@/lib/prisma";

// A lot expiring within this many days is "expiring soon".
export const EXPIRY_WARNING_DAYS = 90;
const SAMPLE_SIZE = 5;

type Sample = { id: string; label: string };

export type Overview = {
  stock: {
    belowThreshold: { count: number; sample: Sample[] };
    expired: { count: number; sample: Sample[] };
    expiringSoon: { count: number; sample: Sample[] };
    missedConsumptions: number;
  };
  purchasing: { ordersToReceive: number; requestsToServe: number };
  finance: { overdueInvoices: number };
  approvals: { orders: number; requests: number; counts: number; invoices: number } | null;
};

function utcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export async function overview(tenantId: string, { includeApprovals, now = new Date() }: { includeApprovals: boolean; now?: Date }): Promise<Overview> {
  const today = utcDay(now);
  const soonLimit = new Date(today.getTime() + EXPIRY_WARNING_DAYS * 86_400_000);
  const lotWhere = { tenantId, quantity: { gt: 0 }, item: { isActive: true } } as const;

  // The columns stock and threshold cannot be compared in a Prisma filter: the list of articles
  // with a threshold is short enough to compare here.
  const [thresholded, expired, expiredSample, soon, soonSample, missed, toReceive, toServe, overdue] = await Promise.all([
    prisma.medicationInventory.findMany({ where: { tenantId, isActive: true, threshold: { gt: 0 } }, select: { id: true, name: true, stock: true, threshold: true }, orderBy: { name: "asc" } }),
    prisma.stockLot.count({ where: { ...lotWhere, expiryDate: { lt: today } } }),
    prisma.stockLot.findMany({ where: { ...lotWhere, expiryDate: { lt: today } }, orderBy: { expiryDate: "asc" }, take: SAMPLE_SIZE, select: { id: true, lotNumber: true, item: { select: { name: true } } } }),
    prisma.stockLot.count({ where: { ...lotWhere, expiryDate: { gte: today, lte: soonLimit } } }),
    prisma.stockLot.findMany({ where: { ...lotWhere, expiryDate: { gte: today, lte: soonLimit } }, orderBy: { expiryDate: "asc" }, take: SAMPLE_SIZE, select: { id: true, lotNumber: true, item: { select: { name: true } } } }),
    prisma.examConsumption.count({ where: { tenantId, status: "insufficient" } }),
    prisma.purchaseOrder.count({ where: { tenantId, status: { in: ["approved", "partially_received"] } } }),
    prisma.internalRequest.count({ where: { tenantId, status: "approved" } }),
    prisma.supplierInvoice.count({ where: { tenantId, status: { in: ["validated", "partially_paid"] }, dueDate: { lt: today } } }),
  ]);

  const below = thresholded.filter((item) => Number(item.stock) <= Number(item.threshold));
  const lotSample = (lots: typeof expiredSample): Sample[] => lots.map((lot) => ({ id: lot.id, label: `${lot.item.name} · ${lot.lotNumber}` }));

  const approvals = includeApprovals
    ? await Promise.all([
        prisma.purchaseOrder.count({ where: { tenantId, status: "draft" } }),
        prisma.internalRequest.count({ where: { tenantId, status: "submitted" } }),
        prisma.stockCount.count({ where: { tenantId, status: "open" } }),
        prisma.supplierInvoice.count({ where: { tenantId, status: "recorded" } }),
      ]).then(([orders, requests, counts, invoices]) => ({ orders, requests, counts, invoices }))
    : null;

  return {
    stock: {
      belowThreshold: { count: below.length, sample: below.slice(0, SAMPLE_SIZE).map((item) => ({ id: item.id, label: item.name })) },
      expired: { count: expired, sample: lotSample(expiredSample) },
      expiringSoon: { count: soon, sample: lotSample(soonSample) },
      missedConsumptions: missed,
    },
    purchasing: { ordersToReceive: toReceive, requestsToServe: toServe },
    finance: { overdueInvoices: overdue },
    approvals,
  };
}
