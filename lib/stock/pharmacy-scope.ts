// What the Pharmacy keeps of the stock when the facility also runs Logistics (docs/adr/0007).
// Pure, unit-tested in pharmacy-scope.test.ts; shared by the routes and the screen.

export const STOCK_MOVEMENT_KINDS = ["receipt", "loss", "transfer", "count"] as const;
export type StockMovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];

// Returned (403) when the Pharmacy is asked for something Logistics now owns.
export const MANAGED_BY_LOGISTICS = "managed_by_logistics";

// With Logistics, deliveries, transfers and counts are recorded there: entered on both sides, a
// delivery would count twice. A loss (broken, expired, lost) happens at the pharmacy and stays.
export function pharmacyMovementKinds(logisticsActive: boolean): readonly StockMovementKind[] {
  return logisticsActive ? ["loss"] : STOCK_MOVEMENT_KINDS;
}

// An article that can be prescribed but has no sale price yet (it would be invoiced 0): typically
// one created in Logistics, which does not set the price. A price of 0 is a choice (free vaccines).
export function needsSalePrice(article: { unitPrice: number | null; articleType?: string | null }): boolean {
  return article.unitPrice === null && (article.articleType == null || article.articleType === "medication");
}
