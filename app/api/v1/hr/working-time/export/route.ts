import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { STAFF_CADRES_BY_CODE } from "@/lib/hr/cadres";
import { parseMonth, payRows } from "@/lib/hr/working-time";
import { auditWorkingTime, buildCounters, loadRules, todayDay } from "@/lib/hr/working-time-service";

// ── GET /api/v1/hr/working-time/export?month=YYYY-MM&lang=fr|en ─────────────
// The month's figures as a CSV file for the payroll. MODULE_HR read; each export is audited.
// Cells that a spreadsheet would read as a formula are neutralised by lib/csv.
export async function GET(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    if (!guard.access.viewer.canRead) return leaveError("forbidden", 403);
    const query = new URL(request.url).searchParams;
    const month = parseMonth(query.get("month"));
    if (!month) return leaveError("invalid_month", 400);
    const rules = await loadRules(guard.access.tenantId);
    if (!rules) return leaveError("not_configured", 409);

    const counters = (await buildCounters(guard.access.tenantId, rules, month, todayDay())) ?? [];
    const rows = payRows(counters.map((row) => ({ ...row, cadre: row.cadre ? STAFF_CADRES_BY_CODE.get(row.cadre)?.label ?? row.cadre : null })), query.get("lang") === "en" ? "en" : "fr");
    await auditWorkingTime(request, guard.access, "working_time_exported", month, { month, people: counters.length });
    // The UTF-8 BOM makes Excel decode accented characters correctly.
    return new NextResponse(`\uFEFF${toCsv(rows)}`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="temps-de-travail-${month}.csv"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[GET /api/v1/hr/working-time/export]", error);
    return leaveError("server_error", 500);
  }
}
