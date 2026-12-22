// Read-only data of the public API (Lot 6). Every resource has an explicit, documented shape:
// nothing of the internal models leaks (no user ids, no health fields, no sale price). Lists are
// paged by cursor on the id, so they stay stable while data changes.
import prisma from "@/lib/prisma";

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

export const RESOURCES = ["articles", "suppliers", "orders", "invoices", "stock"] as const;
export type Resource = (typeof RESOURCES)[number];

export interface PageQuery {
  limit: number;
  after: string | null;
}

// `limit` 1..100 (default 50) and an optional `after` id, both validated by the caller's route.
export function parsePage(params: URLSearchParams): PageQuery | null {
  const rawLimit = params.get("limit");
  const limit = rawLimit === null ? DEFAULT_LIMIT : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return null;
  const after = params.get("after");
  if (after !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(after)) return null;
  return { limit, after };
}

const cursor = (page: PageQuery) => ({ orderBy: { id: "asc" as const }, take: page.limit + 1, ...(page.after ? { cursor: { id: page.after }, skip: 1 } : {}) });

// One more row than asked tells whether there is a next page.
function paged<T extends { id: string }>(rows: T[], page: PageQuery) {
  const data = rows.slice(0, page.limit);
  return { data, nextCursor: rows.length > page.limit ? data[data.length - 1].id : null };
}

const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));
const day = (date: Date | null) => (date === null ? null : date.toISOString().slice(0, 10));

export async function articles(tenantId: string, page: PageQuery) {
  const rows = await prisma.medicationInventory.findMany({
    where: { tenantId },
    select: { id: true, name: true, manufacturer: true, category: true, articleType: true, unit: true, stock: true, threshold: true, supplierId: true },
    ...cursor(page),
  });
  return paged(rows, page);
}

export async function suppliers(tenantId: string, page: PageQuery) {
  const rows = await prisma.supplier.findMany({ where: { tenantId }, select: { id: true, code: true, name: true, phone: true, email: true, address: true, isActive: true }, ...cursor(page) });
  return paged(rows, page);
}

export async function orders(tenantId: string, page: PageQuery) {
  const rows = await prisma.purchaseOrder.findMany({
    where: { tenantId },
    select: {
      id: true, number: true, status: true, supplierId: true, expectedAt: true, currency: true, createdAt: true,
      lines: { select: { id: true, itemId: true, quantity: true, unitsPerPackage: true, unitPrice: true, receivedUnits: true }, orderBy: { id: "asc" } },
    },
    ...cursor(page),
  });
  return paged(
    rows.map(({ expectedAt, lines, ...o }) => ({
      ...o,
      expectedAt: day(expectedAt),
      lines: lines.map((l) => ({ id: l.id, itemId: l.itemId, quantity: Number(l.quantity), unitsPerPackage: Number(l.unitsPerPackage), unitPrice: Number(l.unitPrice), receivedUnits: Number(l.receivedUnits) })),
    })),
    page
  );
}

export async function invoices(tenantId: string, page: PageQuery) {
  const rows = await prisma.supplierInvoice.findMany({
    where: { tenantId },
    select: { id: true, number: true, supplierId: true, orderId: true, supplierRef: true, status: true, invoiceDate: true, dueDate: true, currency: true, subtotal: true, taxAmount: true, total: true, paidAmount: true },
    ...cursor(page),
  });
  return paged(
    rows.map((i) => ({ ...i, invoiceDate: day(i.invoiceDate), dueDate: day(i.dueDate), subtotal: Number(i.subtotal), taxAmount: Number(i.taxAmount), total: Number(i.total), paidAmount: Number(i.paidAmount) })),
    page
  );
}

// One row per lot and depot.
export async function stock(tenantId: string, page: PageQuery) {
  const rows = await prisma.stockLot.findMany({ where: { tenantId, quantity: { gt: 0 } }, select: { id: true, itemId: true, locationId: true, lotNumber: true, expiryDate: true, quantity: true }, ...cursor(page) });
  return paged(rows.map((l) => ({ ...l, expiryDate: day(l.expiryDate), quantity: num(l.quantity) })), page);
}

export const LOADERS = { articles, suppliers, orders, invoices, stock } as const;
