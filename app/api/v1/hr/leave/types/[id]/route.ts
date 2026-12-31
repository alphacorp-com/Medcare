import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseLeaveType } from "@/lib/hr/leave";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { leaveFailureResponse, UUID_RE } from "@/lib/hr/leave-http";

// ── PATCH /api/v1/hr/leave/types/:id ────────────────────────────────────────
// Administrators only. A type is never deleted (requests refer to it): it is deactivated.
// Changing how days are counted does not touch requests already made: each keeps its count.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, userId, isAdmin } = guard.access;
  if (!isAdmin) return leaveError("forbidden", 403);
  const { id } = await params;
  if (!UUID_RE.test(id)) return leaveError("not_found", 404);
  const parsed = parseLeaveType(await request.json().catch(() => null), { partial: true });
  if (!parsed.ok) return leaveError(parsed.error, 400);
  try {
    const existing = await prisma.leaveType.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!existing) return leaveError("not_found", 404);
    const type = await prisma.leaveType.update({ where: { id }, data: parsed.value });
    await recordAuditEvent({ tenantId, actorId: userId, actorType: "tenant_user", action: "hr.leave_type_saved", resourceType: "leave_type", resourceId: id, payload: { fields: Object.keys(parsed.value) }, ...extractRequestMeta(request.headers) });
    return NextResponse.json({ success: true, data: type });
  } catch (error) {
    return leaveFailureResponse(error, "PATCH types");
  }
}
