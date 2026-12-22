import { validateCount } from "@/lib/logistics/inventory";
import { actionRoute } from "@/lib/logistics/services-route";

// ── POST /api/v1/logistics/counts/:id/validate ── books the differences (right `validate`)
export const POST = actionRoute({
  right: "validate",
  notFound: "count_not_found",
  label: "/api/v1/logistics/counts/[id]/validate",
  run: (actor, id) => validateCount(actor, id),
});
