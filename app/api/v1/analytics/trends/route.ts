import { NextResponse } from "next/server";
import { loadActivity, loadBilling, loadConsumption, loadMorbidity } from "@/lib/analytics/datasets-data";
import { parseTrendSpan } from "@/lib/analytics/input";
import { lastMonths } from "@/lib/analytics/period";
import { analyticsError, errorResponse, requireAnalyticsAccess } from "@/lib/analytics/route-auth";
import { buildTrends } from "@/lib/analytics/series";

// ── GET /api/v1/analytics/trends?months=12|24 ── monthly series ending with the current month
// Needs MODULE_ANALYTICS `read`. Shown on screen only: the series hold counts and sums, no
// patient, and sensitive diagnoses appear for a holder of MODULE_HIV only.
export async function GET(request: Request) {
  try {
    const guard = await requireAnalyticsAccess("read");
    if (!guard.ok) return guard.response;
    const { access } = guard;

    const span = parseTrendSpan(new URL(request.url).searchParams.get("months"));
    if (span === "invalid_months") return analyticsError(span, 400);

    const period = lastMonths(span, new Date());
    const [activity, morbidity, billing, consumption] = await Promise.all([
      loadActivity(access.tenantId, period),
      loadMorbidity(access.tenantId, period),
      loadBilling(access.tenantId, period),
      loadConsumption(access.tenantId, period),
    ]);

    const trends = buildTrends({ months: period.months, activity, morbidity, billing, consumption, includeSensitive: access.canSeeSensitive });
    return NextResponse.json({ data: trends, success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, "GET /api/v1/analytics/trends");
  }
}
