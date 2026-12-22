// Weighted-average cost of an article, per stock unit (docs/logistique, lot 4). Pure, unit-tested
// in average-cost.test.ts; lib/stock/movements.ts applies it at every costed receipt.

// Four decimals: a package price over its content (4900 / 300) keeps its precision through
// successive averages, the stock journal's own cost is kept to the cent.
export const roundCost = (value: number): number => Math.round(value * 10_000) / 10_000;

export interface CostState {
  // Quantity in stock, all depots, before the receipt.
  stock: number;
  // Current average, null while no receipt ever carried a cost.
  averageCost: number | null;
  quantity: number;
  // Cost of one unit received; null for a donation or an allocation.
  unitCost: number | null;
}

// A receipt without cost (donation, allocation) leaves the average as it is: what arrives is
// valued at the current average, and does not drag the cost of later purchases down.
// The first costed receipt sets the average: stock held before it had no known cost.
export function nextAverageCost({ stock, averageCost, quantity, unitCost }: CostState): number | null {
  if (unitCost === null) return averageCost;
  if (averageCost === null || stock <= 0) return roundCost(unitCost);
  return roundCost((stock * averageCost + quantity * unitCost) / (stock + quantity));
}

// Value of a quantity at the average cost; null when the article has no cost yet.
export const stockValue = (quantity: number, averageCost: number | null): number | null =>
  averageCost === null ? null : Math.round(quantity * averageCost * 100) / 100;
