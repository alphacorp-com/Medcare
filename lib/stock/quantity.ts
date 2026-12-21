// Stock quantities are DECIMAL(14,3) in the database (docs/adr/0002). The stock code and the API
// work with numbers: convert at the database boundary. Prisma returns a Decimal object, which
// JSON turns into a string and which `+` would concatenate. Pure, unit-tested in quantity.test.ts.

// Three decimals, the column's scale: keeps sums of fractions from drifting (0.1 + 0.2).
export const roundQuantity = (value: number): number => Math.round(value * 1000) / 1000;

// A Prisma Decimal converts through its valueOf (a string), so Number() is enough.
export const toQuantity = (value: number | { toString(): string }): number => roundQuantity(Number(value));

const QUANTITY_KEYS = ["stock", "threshold", "quantity", "balanceAfter"] as const;

type Plain<T> = { [K in keyof T]: K extends (typeof QUANTITY_KEYS)[number] ? number : T[K] };

// A database row ready for a JSON response: its quantity columns as numbers. Prices and unit
// costs are left as they are.
export function plainQuantities<T extends object>(row: T): Plain<T> {
  const copy: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  for (const key of QUANTITY_KEYS) {
    if (copy[key] !== undefined && copy[key] !== null) copy[key] = toQuantity(copy[key] as number);
  }
  return copy as Plain<T>;
}
