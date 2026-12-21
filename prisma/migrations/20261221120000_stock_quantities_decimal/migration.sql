-- Stock quantities become decimal (ADR 0002). Lossless from integer; the CHECK constraints are
-- kept and re-validated. Entry is still limited to whole units by lib/stock/input.
-- Each ALTER rewrites its table under an exclusive lock: apply outside working hours.

-- AlterTable
ALTER TABLE "tenant_template"."medication_inventory" ALTER COLUMN "stock" SET DATA TYPE DECIMAL(14,3),
ALTER COLUMN "threshold" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "tenant_template"."stock_lots" ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "tenant_template"."stock_movements" ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,3),
ALTER COLUMN "balance_after" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "tenant_template"."surgical_supply_uses" ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,3);
