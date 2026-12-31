import { NextResponse } from "next/server";
import { recordAuditEventOrThrow, extractRequestMeta } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildExportTable, PERSONAL_DATASETS } from "@/lib/analytics/datasets";
import { loadDataset } from "@/lib/analytics/datasets-data";
import { exportFilename, parseExportRequest } from "@/lib/analytics/input";
import { getOrCreatePseudonymKey } from "@/lib/analytics/pseudonym-key";
import { analyticsError, errorResponse, requireAnalyticsAccess } from "@/lib/analytics/route-auth";

// An export is a deliberate act, not a page load: ten an hour per person is ample, and
// bounds what a stolen session can pull out.
const EXPORTS_PER_HOUR = 10;

// ── POST /api/v1/analytics/exports ── an anonymised CSV meant to leave the facility
// Body: { dataset, level, from, to }. Needs MODULE_ANALYTICS `validate`. POST, not GET: the
// call is audited and must not be replayed by a link, a prefetch or a cache.
export async function POST(request: Request) {
  try {
    const guard = await requireAnalyticsAccess("validate");
    if (!guard.ok) return guard.response;
    const { access } = guard;

    const parsed = parseExportRequest(await request.json().catch(() => null), new Date());
    if (typeof parsed === "string") return analyticsError(parsed, 400);

    if (!checkRateLimit(`analytics-export:${access.userId}`, EXPORTS_PER_HOUR, 60 * 60_000).allowed) {
      return analyticsError("too_many_exports", 429);
    }

    const rows = await loadDataset(parsed.dataset, access.tenantId, parsed.period);
    const personal = PERSONAL_DATASETS.has(parsed.dataset);
    const table = buildExportTable(rows, parsed.level, {
      // Only a detailed export of people needs the key: an aggregated one must not create it.
      key: personal && parsed.level === "detailed" ? await getOrCreatePseudonymKey(access.tenantId, access.userId) : Buffer.alloc(0),
      includeSensitiveAggregates: access.canSeeSensitive,
    });

    // Written before the file is sent, and a failed write aborts the request (500): an export
    // nobody can trace must not leave.
    await recordAuditEventOrThrow({
      tenantId: access.tenantId,
      actorId: access.userId,
      actorType: "tenant_user",
      action: "analytics.export",
      resourceType: "analytics_export",
      payload: {
        dataset: parsed.dataset,
        level: parsed.level,
        from: parsed.period.from,
        to: parsed.period.to,
        rowCount: table.rows.length,
        suppressedCells: table.suppressedCells,
        excludedSensitive: table.excludedSensitive,
        sensitiveIncluded: parsed.dataset === "morbidity" && parsed.level === "aggregated" && access.canSeeSensitive,
      },
      ...extractRequestMeta(request.headers),
    });

    return new NextResponse("\uFEFF" + toCsv([table.header, ...table.rows]), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFilename(parsed)}"`,
        "Cache-Control": "no-store",
        "X-Export-Rows": String(table.rows.length),
        "X-Export-Suppressed-Cells": String(table.suppressedCells),
        "X-Export-Excluded-Sensitive": String(table.excludedSensitive),
      },
    });
  } catch (error) {
    return errorResponse(error, "POST /api/v1/analytics/exports");
  }
}
