import { cancelCount } from "@/lib/logistics/inventory";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/counts/:id/cancel ── abandons an open inventory, nothing is booked
export const POST = actionRoute({
  right: "update",
  notFound: "count_not_found",
  label: "/api/v1/logistics/counts/[id]/cancel",
  run: (actor, id) => cancelCount(actor, id),
});
