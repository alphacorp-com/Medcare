import { revokeApiKey } from "@/lib/logistics/api-keys";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/api-keys/:id/revoke ── the key stops working at once
export const POST = actionRoute({
  right: "validate",
  notFound: "key_not_found",
  label: "/api/v1/logistics/api-keys/[id]/revoke",
  run: (actor, id) => revokeApiKey(actor, id),
});
