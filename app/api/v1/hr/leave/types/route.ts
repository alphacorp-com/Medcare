import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseLeaveType, type LeaveTypeInput } from "@/lib/hr/leave";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse } from "@/lib/hr/leave-http";

// ── GET /api/v1/hr/leave/types ──────────────────────────────────────────────
// Leave types of the facility. Everyone needs them to ask for a leave; inactive types are
// listed for administrators only.
export async function GET() {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, isAdmin } = guard.access;
  const types = await prisma.leaveType.findMany({
    where: { tenantId, ...(isAdmin ? {} : { isActive: true }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, annualDays: true, dayCount: true, carryOverMaxDays: true, requiresDocument: true, confidential: true, isActive: true },
  });
  return NextResponse.json({ success: true, data: types });
}

// ── POST /api/v1/hr/leave/types ─────────────────────────────────────────────
// Administrators only: a type is a rule of the facility.
export async function POST(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, isAdmin } = guard.access;
  if (!isAdmin) return leaveError("forbidden", 403);
  const parsed = parseLeaveType(await request.json().catch(() => null), { partial: false });
  if (!parsed.ok) return leaveError(parsed.error, 400);
  try {
    const type = await prisma.leaveType.create({ data: { ...(parsed.value as LeaveTypeInput), tenantId } });
    await recordAuditEvent({ tenantId, actorId: userId, actorType: "tenant_user", action: "hr.leave_type_saved", resourceType: "leave_type", resourceId: type.id, payload: { created: true, name: type.name }, ...extractRequestMeta(request.headers) });
    return NextResponse.json({ success: true, data: type }, { status: 201 });
  } catch (error) {
    return leaveFailureResponse(error, "POST types");
  }
}
