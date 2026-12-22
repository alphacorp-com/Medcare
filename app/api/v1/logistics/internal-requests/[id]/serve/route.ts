import { serveInternalRequest } from "@/lib/logistics/internal-requests";
import { actionRoute } from "@/lib/logistics/services-route";
import { parseLineQuantities } from "@/lib/logistics/services-input";

// ── POST /api/v1/logistics/internal-requests/:id/serve ── { lines: [{ lineId, quantity }] }
export const POST = actionRoute({
  right: "update",
  notFound: "request_not_found",
  label: "/api/v1/logistics/internal-requests/[id]/serve",
  parse: (body) => parseLineQuantities(body),
  run: (actor, id, answers) => serveInternalRequest(actor, id, answers),
});
