import { rejectInternalRequest } from "@/lib/logistics/internal-requests";
import { parseCloseReason } from "@/lib/logistics/purchasing-input";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/internal-requests/:id/reject ── { reason }
export const POST = actionRoute({
  right: "validate",
  notFound: "request_not_found",
  label: "/api/v1/logistics/internal-requests/[id]/reject",
  parse: parseCloseReason,
  run: (actor, id, reason) => rejectInternalRequest(actor, id, reason),
});
