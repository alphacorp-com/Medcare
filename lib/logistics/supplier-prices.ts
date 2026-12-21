import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { toQuantity } from "@/lib/stock/quantity";

type Tx = Prisma.TransactionClient;

// Keeps the last known price of each article at a supplier ("quote" or "order" says where it
// comes from). One atomic upsert per line: two approvals at once cannot collide on the unique
// index. The conflict target repeats the partial index it relies on (migration), because the
// packaging may be absent.
export async function recordSupplierPrices(
  tx: Tx,
  tenantId: string,
  supplierId: string,
  lines: { itemId: string; packagingId: string | null; unitPrice: number }[],
  source: "quote" | "order"
) {
  for (const line of lines) {
    await tx.$executeRaw(
      line.packagingId
        ? Prisma.sql`
            INSERT INTO "tenant_template"."supplier_prices" (id, tenant_id, supplier_id, item_id, packaging_id, unit_price, source, updated_at)
            VALUES (gen_random_uuid(), ${tenantId}::uuid, ${supplierId}::uuid, ${line.itemId}::uuid, ${line.packagingId}::uuid, ${line.unitPrice}, ${source}, now())
            ON CONFLICT (supplier_id, item_id, packaging_id) WHERE packaging_id IS NOT NULL
            DO UPDATE SET unit_price = EXCLUDED.unit_price, source = EXCLUDED.source, updated_at = now()`
        : Prisma.sql`
            INSERT INTO "tenant_template"."supplier_prices" (id, tenant_id, supplier_id, item_id, packaging_id, unit_price, source, updated_at)
            VALUES (gen_random_uuid(), ${tenantId}::uuid, ${supplierId}::uuid, ${line.itemId}::uuid, NULL, ${line.unitPrice}, ${source}, now())
            ON CONFLICT (supplier_id, item_id) WHERE packaging_id IS NULL
            DO UPDATE SET unit_price = EXCLUDED.unit_price, source = EXCLUDED.source, updated_at = now()`
    );
  }
}

export async function listSupplierPrices(tenantId: string, filter: { supplierId?: string }) {
  const prices = await prisma.supplierPrice.findMany({
    where: { tenantId, ...(filter.supplierId ? { supplierId: filter.supplierId } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 1000,
    select: { id: true, supplierId: true, itemId: true, packagingId: true, unitPrice: true, source: true, updatedAt: true },
  });
  return prices.map((p) => ({ ...p, unitPrice: toQuantity(p.unitPrice) }));
}
