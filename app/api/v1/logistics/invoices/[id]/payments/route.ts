import { recordPayment } from "@/lib/logistics/finance";
import { parsePayment } from "@/lib/logistics/finance-input";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/invoices/:id/payments ── { amount, method, paidAt?, reference? }
// Paying is spending money: it needs the `validate` right, like validating the invoice.
export const POST = actionRoute({
  right: "validate",
  notFound: "invoice_not_found",
  label: "/api/v1/logistics/invoices/[id]/payments",
  parse: (body) => parsePayment(body),
  run: (actor, id, payment) => recordPayment(actor, id, payment),
});
