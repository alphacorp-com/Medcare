// Shared by the services modules (internal requests, consumption, inventory): their error
// type, the transaction options, audit, and the lookups every one of them needs.
import { Prisma } from "@prisma/client";
import { recordAuditEvent } from "@/lib/audit";
import type { Actor } from "@/lib/logistics/purchasing";

export type Tx = Prisma.TransactionClient;
export type { Actor };

export type ServicesErrorCode =
  | "request_not_found"
  | "declaration_not_found"
  | "count_not_found"
  | "count_line_not_found"
  | "location_not_found"
  | "central_store_missing"
  | "article_not_found"
  | "invalid_status"
  | "not_requester"
  | "line_mismatch"
  | "over_approval"
  | "over_serving"
  | "nothing_approved"
  | "nothing_served"
  | "depot_not_tracked"
  | "central_depot_forbidden"
  | "count_in_progress"
  | "empty_depot"
  | "invoice_not_found"
  | "order_not_found"
  | "order_not_invoiceable"
  | "order_supplier_mismatch"
  | "order_line_not_found"
  | "total_mismatch"
  | "duplicate_invoice"
  | "discrepancy_reason_required"
  | "over_payment"
  | "export_not_found"
  | "accounting_not_configured"
  | "nothing_to_export"
  | "entry_unbalanced"
  | "already_exported"
  | "equipment_not_found"
  | "duplicate_code"
  | "supplier_not_found"
  | "catalog_entry_not_found"
  | "recipe_line_not_found"
  | "duplicate_article"
  | "key_not_found"
  | "too_many_keys"
  | "barcode_taken"
  | "barcode_not_found"
  | "packaging_not_found";

export class ServicesError extends Error {
  constructor(
    readonly code: ServicesErrorCode,
    readonly line?: number
  ) {
    super(code);
  }
}

export const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export const audit = (actor: Actor, action: string, resourceType: string, resourceId: string, payload: Record<string, unknown>) =>
  recordAuditEvent({ tenantId: actor.tenantId, actorId: actor.userId, actorType: "tenant_user", action, resourceType, resourceId, payload });

export const LIST_LIMIT = 200;

// An active depot of this facility, or a refusal.
export async function activeLocation(tx: Tx, tenantId: string, locationId: string) {
  const location = await tx.storageLocation.findFirst({
    where: { id: locationId, tenantId, isActive: true },
    select: { id: true, name: true, isCentral: true, isTracked: true },
  });
  if (!location) throw new ServicesError("location_not_found");
  return location;
}

export async function centralStore(tx: Tx, tenantId: string) {
  const store = await tx.storageLocation.findFirst({ where: { tenantId, isActive: true, isCentral: true }, select: { id: true, name: true, isCentral: true, isTracked: true } });
  if (!store) throw new ServicesError("central_store_missing");
  return store;
}

// Every article of the lines belongs to the facility; the error carries the line's position.
export async function assertArticles(tx: Tx, tenantId: string, itemIds: string[]) {
  const found = await tx.medicationInventory.findMany({ where: { tenantId, id: { in: itemIds } }, select: { id: true } });
  const known = new Set(found.map((i) => i.id));
  const index = itemIds.findIndex((id) => !known.has(id));
  if (index >= 0) throw new ServicesError("article_not_found", index);
}

// Locks the row of a document so two decisions on it (approve and cancel, two serves…) cannot
// interleave; the table name comes from this closed list, never from a request.
const LOCKABLE = { internal_requests: "request_not_found", stock_counts: "count_not_found", supplier_invoices: "invoice_not_found", purchase_orders: "order_not_found" } as const;

export async function lockStatus(tx: Tx, table: keyof typeof LOCKABLE, tenantId: string, id: string) {
  const rows = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`
    SELECT status::text AS status FROM "tenant_template".${Prisma.raw(`"${table}"`)}
    WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE
  `);
  if (rows.length === 0) throw new ServicesError(LOCKABLE[table]);
  return rows[0].status;
}
