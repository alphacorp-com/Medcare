import { NextResponse } from "next/server";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseYear } from "@/lib/hr/leave";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse } from "@/lib/hr/leave-http";
import { carryOverBalances } from "@/lib/hr/leave-service";

// ── POST /api/v1/hr/leave/balances/carry-over ───────────────────────────────
// Body: { fromYear }. Carries everyone's unused days of `fromYear` into the next year, capped
// by each type. Only a finished year can be carried. MODULE_HR update. Safe to run again.
export async function POST(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, canUpdate } = guard.access;
  if (!canUpdate) return leaveError("forbidden", 403);
  const body = (await request.json().catch(() => null)) as { fromYear?: unknown } | null;
  const today = new Date();
  const fromYear = parseYear(body?.fromYear, today);
  if (fromYear === null || fromYear >= today.getUTCFullYear()) return leaveError("invalid_year", 400);
  try {
    const written = await carryOverBalances(tenantId, userId, fromYear);
    await recordAuditEvent({ tenantId, actorId: userId, actorType: "tenant_user", action: "hr.leave_carried_over", resourceType: "leave_balance", payload: { fromYear, balances: written }, ...extractRequestMeta(request.headers) });
    return NextResponse.json({ success: true, data: { fromYear, balances: written } });
  } catch (error) {
    return leaveFailureResponse(error, "POST carry-over");
  }
}
