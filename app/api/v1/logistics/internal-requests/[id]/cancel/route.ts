import { cancelInternalRequest } from "@/lib/logistics/internal-requests";
import { parseCloseReason } from "@/lib/logistics/purchasing-input";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/internal-requests/:id/cancel ── { reason }
// Withdrawn by the user who made the request (the `create` right is the requester's).
export const POST = actionRoute({
  right: "create",
  notFound: "request_not_found",
  label: "/api/v1/logistics/internal-requests/[id]/cancel",
  parse: parseCloseReason,
  run: (actor, id, reason) => cancelInternalRequest(actor, id, reason),
});
