import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { adjustRefusal } from "@/lib/hr/working-time";
import { auditWorkingTime, timeViewerOf } from "@/lib/hr/working-time-service";

// ── PATCH /api/v1/hr/working-time/adjustments/:id ───────────────────────────
// Cancel a movement recorded by mistake: it stays listed, struck through, and no longer
// counts. MODULE_HR update, never on one's own counter.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId } = guard.access;
    const { id } = await params;
    const adjustment = UUID_RE.test(id) ? await prisma.timeAdjustment.findFirst({ where: { id, tenantId }, select: { userId: true, kind: true, minutes: true } }) : null;
    if (!adjustment) return leaveError(guard.access.canUpdate ? "not_found" : "forbidden", guard.access.canUpdate ? 404 : 403);
    const refusal = adjustRefusal(timeViewerOf(guard.access), adjustment.userId);
    if (refusal) return leaveError(refusal, 403);

    const cancelled = await prisma.timeAdjustment.updateMany({ where: { id, tenantId, cancelledAt: null }, data: { cancelledAt: new Date(), cancelledById: guard.access.userId } });
    if (cancelled.count === 0) return leaveError("already_cancelled", 409);
    await auditWorkingTime(request, guard.access, "time_adjustment_cancelled", id, { userId: adjustment.userId, kind: adjustment.kind, minutes: adjustment.minutes });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/hr/working-time/adjustments/:id]", error);
    return leaveError("server_error", 500);
  }
}
