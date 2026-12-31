import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { toDay } from "@/lib/hr/working-time";
import { auditWorkingTime } from "@/lib/hr/working-time-service";

// ── DELETE /api/v1/hr/working-time/holidays/:id ─────────────────────────────
// Remove a public holiday. Administrators only; the audit trail keeps its date.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, isAdmin } = guard.access;
    if (!isAdmin) return leaveError("forbidden", 403);
    const { id } = await params;
    const holiday = UUID_RE.test(id) ? await prisma.publicHoliday.findFirst({ where: { id, tenantId }, select: { date: true } }) : null;
    if (!holiday) return leaveError("not_found", 404);
    await prisma.publicHoliday.deleteMany({ where: { id, tenantId } });
    await auditWorkingTime(request, guard.access, "holiday_removed", id, { date: toDay(holiday.date) });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/v1/hr/working-time/holidays/:id]", error);
    return leaveError("server_error", 500);
  }
}
