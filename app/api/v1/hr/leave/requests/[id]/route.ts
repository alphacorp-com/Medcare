import { NextResponse } from "next/server";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseLeaveAction } from "@/lib/hr/leave";
import { HR_MODULE, leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse, UUID_RE } from "@/lib/hr/leave-http";
import { actOnLeaveRequest, leaveDetail, namesFor, toLeaveDTO } from "@/lib/hr/leave-service";
import { notifyUser } from "@/lib/notifications/notify";

// ── GET /api/v1/hr/leave/requests/:id ───────────────────────────────────────
// One request with the cover of the person's team over the period. 404 for a request the
// caller may not see, as for one that does not exist.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID_RE.test(id)) return leaveError("not_found", 404);
  try {
    return NextResponse.json({ success: true, data: await leaveDetail(guard.access.tenantId, guard.access.viewer, id) });
  } catch (error) {
    return leaveFailureResponse(error, "GET request");
  }
}

const NOTICE: Record<"approve" | "reject" | "cancel", string> = {
  approve: "Votre congé est accordé",
  reject: "Votre congé est refusé",
  cancel: "Votre congé est annulé",
};

// ── PATCH /api/v1/hr/leave/requests/:id ─────────────────────────────────────
// Body: { action: "opinion", opinion, note? } | { action: "approve", note?, documentReceived? }
//     | { action: "reject", note } | { action: "cancel", note? }
// Who may do which is decided in lib/hr/leave.ts (leaveActionRefusal) on the state read
// under lock. Nobody acts on their own leave, except to withdraw a pending request.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, viewer } = guard.access;
  const { id } = await params;
  if (!UUID_RE.test(id)) return leaveError("not_found", 404);
  const parsed = parseLeaveAction(await request.json().catch(() => null));
  if (!parsed.ok) return leaveError(parsed.error, 400);
  try {
    const { row, previousStatus, shiftsMarked } = await actOnLeaveRequest(tenantId, viewer, id, parsed.value);
    const action = parsed.value.action;
    await recordAuditEvent({
      tenantId,
      actorId: userId,
      actorType: "tenant_user",
      action: action === "opinion" ? "hr.leave_opinion" : action === "cancel" ? "hr.leave_cancelled" : "hr.leave_decided",
      resourceType: "leave_request",
      resourceId: row.id,
      payload: { staffMemberId: row.staffMemberId, from: previousStatus, to: row.status, ...(action === "opinion" ? { opinion: parsed.value.opinion } : {}), ...(action === "approve" ? { shiftsMarked } : {}) },
      ...extractRequestMeta(request.headers),
    });

    // The person is told of a decision taken by someone else (notifyUser skips the actor).
    if (action !== "opinion" && row.staffMember.tenantUserId) {
      await notifyUser({
        tenantId,
        moduleId: HR_MODULE,
        recipientId: row.staffMember.tenantUserId,
        title: NOTICE[action],
        body: `Du ${row.startDate.toISOString().slice(0, 10)} au ${row.endDate.toISOString().slice(0, 10)}.`,
        link: "/leave?tab=mine",
        resourceType: "leave_request",
        resourceId: row.id,
        actorId: userId,
      });
    }

    return NextResponse.json({ success: true, data: { ...toLeaveDTO(row, viewer, await namesFor(tenantId, [row])), shiftsMarked } });
  } catch (error) {
    return leaveFailureResponse(error, "PATCH request");
  }
}
