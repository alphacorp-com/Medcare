// Amounts, matching and due dates of supplier invoices. Pure, unit-tested in finance-math.test.ts.
import { round2 } from "@/lib/logistics/purchasing-math";
import { roundQuantity } from "@/lib/stock/quantity";

export const invoiceLineTotal = (line: { quantity: number; unitPrice: number }): number => round2(line.quantity * line.unitPrice);

export const invoiceSubtotal = (lines: readonly { quantity: number; unitPrice: number }[]): number => round2(lines.reduce((sum, l) => sum + invoiceLineTotal(l), 0));

// Total as the supplier printed it: the lines (before tax) plus the tax amount typed on the invoice.
export const invoiceTotal = (subtotal: number, taxAmount: number): number => round2(subtotal + taxAmount);

export type Discrepancy = "unmatched" | "quantity_over" | "price_differs";

export interface OrderLineMatch {
  unitPrice: number;
  // Packages (or stock units without packaging) received so far, and already billed by the
  // other validated invoices.
  receivedQuantity: number;
  invoicedQuantity: number;
}

// What does not fit between an invoice line and what was ordered and received. Billing less than
// what was received is normal (the rest is billed later): only billing more is a discrepancy.
export function lineDiscrepancies(line: { quantity: number; unitPrice: number }, order: OrderLineMatch | null): Discrepancy[] {
  if (!order) return ["unmatched"];
  const out: Discrepancy[] = [];
  if (roundQuantity(line.quantity) > roundQuantity(order.receivedQuantity - order.invoicedQuantity)) out.push("quantity_over");
  if (round2(line.unitPrice) !== round2(order.unitPrice)) out.push("price_differs");
  return out;
}

export type AgeBucket = "not_due" | "d0_30" | "d31_60" | "d61_plus";

const DAY = 86_400_000;

// How late an unpaid invoice is, in calendar days at `today` (both at UTC midnight).
export function ageBucket(dueDate: Date | null, today: Date): AgeBucket {
  if (!dueDate) return "not_due";
  const late = Math.floor((today.getTime() - dueDate.getTime()) / DAY);
  if (late <= 0) return "not_due";
  if (late <= 30) return "d0_30";
  return late <= 60 ? "d31_60" : "d61_plus";
}

export const outstanding = (total: number, paid: number): number => round2(total - paid);

export const statusAfterPayment = (total: number, paid: number): "paid" | "partially_paid" => (outstanding(total, paid) <= 0 ? "paid" : "partially_paid");
