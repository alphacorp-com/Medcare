import { approveInternalRequest } from "@/lib/logistics/internal-requests";
import { actionRoute } from "@/lib/logistics/services-route";
import { parseLineQuantities } from "@/lib/logistics/services-input";

// ── POST /api/v1/logistics/internal-requests/:id/approve ── { lines: [{ lineId, quantity }] }
export const POST = actionRoute({
  right: "validate",
  notFound: "request_not_found",
  label: "/api/v1/logistics/internal-requests/[id]/approve",
  parse: (body) => parseLineQuantities(body),
  run: (actor, id, answers) => approveInternalRequest(actor, id, answers),
});
