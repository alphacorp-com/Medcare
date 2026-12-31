import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseBalance, parseYear } from "@/lib/hr/leave";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse } from "@/lib/hr/leave-http";
import { loadBalances } from "@/lib/hr/leave-service";

// ── GET /api/v1/hr/leave/balances?year= ─────────────────────────────────────
// Balances of everyone in post, for the types that have a quota. MODULE_HR read. A
// confidential type (maternity…) is listed only for those who decide: its days taken would
// otherwise tell a reader who was on that leave.
export async function GET(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, viewer } = guard.access;
  if (!viewer.canRead) return leaveError("forbidden", 403);
  const today = new Date();
  const year = parseYear(new URL(request.url).searchParams.get("year") ?? today.getUTCFullYear(), today);
  if (year === null) return leaveError("invalid_year", 400);
  try {
    const staff = await prisma.staffMember.findMany({
      where: { tenantId, inPost: true, leftAt: null },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, cadre: true, departmentId: true },
    });
    const balances = await loadBalances(tenantId, staff.map((member) => member.id), year);
    return NextResponse.json({
      success: true,
      data: { year, staff: staff.map((member) => ({ ...member, balances: (balances.get(member.id) ?? []).filter((balance) => balance.summary.entitled !== null && (viewer.canDecide || !balance.confidential)) })) },
    });
  } catch (error) {
    return leaveFailureResponse(error, "GET balances");
  }
}

// ── PUT /api/v1/hr/leave/balances ───────────────────────────────────────────
// Body: { staffMemberId, leaveTypeId, year, entitledDays, carriedDays? }
// Sets one person's entitlement for one year (part-time, hired mid-year, days carried by
// hand). MODULE_HR update; nobody sets their own.
export async function PUT(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, viewer, canUpdate } = guard.access;
  if (!canUpdate) return leaveError("forbidden", 403);
  const parsed = parseBalance(await request.json().catch(() => null), new Date());
  if (!parsed.ok) return leaveError(parsed.error, 400);
  const input = parsed.value;
  if (input.staffMemberId === viewer.staffMemberId) return leaveError("own_balance", 403);
  try {
    const [staff, type] = await Promise.all([
      prisma.staffMember.findFirst({ where: { id: input.staffMemberId, tenantId }, select: { id: true } }),
      prisma.leaveType.findFirst({ where: { id: input.leaveTypeId, tenantId }, select: { id: true } }),
    ]);
    if (!staff) return leaveError("invalid_staff", 400);
    if (!type) return leaveError("invalid_type", 400);
    const where = { staffMemberId_leaveTypeId_year: { staffMemberId: staff.id, leaveTypeId: type.id, year: input.year } };
    const values = { entitledDays: input.entitledDays, carriedDays: input.carriedDays, updatedById: userId };
    const balance = await prisma.leaveBalance.upsert({ where, update: values, create: { tenantId, staffMemberId: staff.id, leaveTypeId: type.id, year: input.year, ...values } });
    await recordAuditEvent({
      tenantId,
      actorId: userId,
      actorType: "tenant_user",
      action: "hr.leave_balance_set",
      resourceType: "leave_balance",
      resourceId: balance.id,
      payload: { staffMemberId: staff.id, leaveTypeId: type.id, year: input.year, entitledDays: input.entitledDays, carriedDays: input.carriedDays },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true, data: { id: balance.id } });
  } catch (error) {
    return leaveFailureResponse(error, "PUT balances");
  }
}
