// Quantities and prices of purchase orders. Pure, unit-tested in purchasing-math.test.ts.
import { roundQuantity } from "@/lib/stock/quantity";

export interface OrderedLine {
  quantity: number;
  unitsPerPackage: number;
  unitPrice: number;
  receivedUnits: number;
}

// An order line is expressed in packages (or stock units without packaging): stock units.
export const orderedUnits = (line: Pick<OrderedLine, "quantity" | "unitsPerPackage">): number => roundQuantity(line.quantity * line.unitsPerPackage);

export const remainingUnits = (line: OrderedLine): number => Math.max(0, roundQuantity(orderedUnits(line) - line.receivedUnits));

export const round2 = (value: number): number => Math.round(value * 100) / 100;

export const lineTotal = (line: Pick<OrderedLine, "quantity" | "unitPrice">): number => round2(line.quantity * line.unitPrice);

export const orderTotal = (lines: readonly Pick<OrderedLine, "quantity" | "unitPrice">[]): number => round2(lines.reduce((sum, l) => sum + lineTotal(l), 0));

// What one stock unit cost: the price of the package over its content. Kept to the cent, the
// precision of the stock journal's cost.
export const costPerStockUnit = (unitPrice: number, unitsPerPackage: number): number => round2(unitPrice / unitsPerPackage);

// Status of an order that is being received: complete only when every line is.
export function statusAfterReceipt(lines: readonly OrderedLine[]): "received" | "partially_received" {
  return lines.every((line) => remainingUnits(line) === 0) ? "received" : "partially_received";
}
