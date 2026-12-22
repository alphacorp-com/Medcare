import { validateInvoice } from "@/lib/logistics/finance";
import { parseValidation } from "@/lib/logistics/finance-input";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/invoices/:id/validate ── { reason? } (required when the match shows discrepancies)
export const POST = actionRoute({
  right: "validate",
  notFound: "invoice_not_found",
  label: "/api/v1/logistics/invoices/[id]/validate",
  parse: parseValidation,
  run: (actor, id, { reason }) => validateInvoice(actor, id, reason),
});
