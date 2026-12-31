import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseLeaveRequest, type LeaveStatus } from "@/lib/hr/leave";
import { HR_MODULE, leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse } from "@/lib/hr/leave-http";
import { createLeaveRequest, listLeaveRequests, namesFor, toLeaveDTO } from "@/lib/hr/leave-service";
import { notifyModule, notifyUser } from "@/lib/notifications/notify";

const STATUSES: LeaveStatus[] = ["pending", "approved", "rejected", "cancelled"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value: string | null) => (value && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ? new Date(`${value}T00:00:00.000Z`) : undefined);

// ── GET /api/v1/hr/leave/requests?status=&from=&to= ─────────────────────────
// Requests the caller may see: all with MODULE_HR read, otherwise their own and those of the
// services they head. `from`/`to` keep the requests overlapping that period (calendar).
export async function GET(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, viewer } = guard.access;
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  if (status && !STATUSES.includes(status as LeaveStatus)) return leaveError("invalid_status", 400);
  try {
    const data = await listLeaveRequests(tenantId, viewer, { status: (status as LeaveStatus) || undefined, from: day(params.get("from")), to: day(params.get("to")) });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return leaveFailureResponse(error, "GET requests");
  }
}

// ── POST /api/v1/hr/leave/requests ──────────────────────────────────────────
// Body: { leaveTypeId, startDate, endDate, reason?, staffMemberId? }
// Without staffMemberId the caller asks for themself; with it, MODULE_HR create is needed.
export async function POST(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, viewer } = guard.access;
  const parsed = parseLeaveRequest(await request.json().catch(() => null), new Date());
  if (!parsed.ok) return leaveError(parsed.error, 400);
  try {
    const row = await createLeaveRequest(tenantId, viewer, parsed.value);
    await recordAuditEvent({
      tenantId,
      actorId: userId,
      actorType: "tenant_user",
      action: "hr.leave_requested",
      resourceType: "leave_request",
      resourceId: row.id,
      // Neither the type nor the reason: the audit trail is read more widely than they are.
      payload: { staffMemberId: row.staffMemberId, days: row.days, forSomeoneElse: row.staffMemberId !== viewer.staffMemberId },
      ...extractRequestMeta(request.headers),
    });

    // Those who decide, and the head of the person's service. The type is left out of the
    // text: a notification is read at a glance, sometimes over a shoulder.
    const notice = {
      tenantId,
      moduleId: HR_MODULE,
      title: `Demande de congé — ${row.staffMember.fullName}`,
      body: `Du ${row.startDate.toISOString().slice(0, 10)} au ${row.endDate.toISOString().slice(0, 10)} (${row.days} j).`,
      link: "/leave?tab=requests",
      resourceType: "leave_request",
      resourceId: row.id,
      actorId: userId,
    };
    await notifyModule({ ...notice, action: "validate", excludeUserId: userId });
    if (row.staffMember.departmentId) {
      const department = await prisma.department.findFirst({ where: { id: row.staffMember.departmentId, tenantId }, select: { headId: true } });
      if (department?.headId) await notifyUser({ ...notice, recipientId: department.headId });
    }

    return NextResponse.json({ success: true, data: toLeaveDTO(row, viewer, await namesFor(tenantId, [row])) }, { status: 201 });
  } catch (error) {
    return leaveFailureResponse(error, "POST requests");
  }
}
