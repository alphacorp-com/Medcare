import { cancelInvoice } from "@/lib/logistics/finance";
import { parseCloseReason } from "@/lib/logistics/purchasing-input";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/invoices/:id/cancel ── { reason }; refused once a payment was recorded
export const POST = actionRoute({
  right: "update",
  notFound: "invoice_not_found",
  label: "/api/v1/logistics/invoices/[id]/cancel",
  parse: parseCloseReason,
  run: (actor, id, reason) => cancelInvoice(actor, id, reason),
});
