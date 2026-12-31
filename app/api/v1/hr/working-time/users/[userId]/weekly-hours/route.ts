import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { adjustRefusal, parseWeeklyHours } from "@/lib/hr/working-time";
import { auditWorkingTime, timeViewerOf } from "@/lib/hr/working-time-service";

// ── PUT /api/v1/hr/working-time/users/:userId/weekly-hours ──────────────────
// A person's own weekly time (part-time), or `null` to go back to the facility's.
// MODULE_HR update, never one's own. Kept on the person's line of the staff register.
export async function PUT(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId } = guard.access;
    const { userId } = await params;
    if (!UUID_RE.test(userId)) return leaveError("not_found", 404);
    const refusal = adjustRefusal(timeViewerOf(guard.access), userId);
    if (refusal) return leaveError(refusal, 403);
    const body: unknown = await request.json().catch(() => null);
    const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>).weeklyHours : undefined;
    const weeklyMinutes = raw === null ? null : parseWeeklyHours(raw);
    if (raw !== null && weeklyMinutes === null) return leaveError("invalid_weekly_hours", 400);

    const member = await prisma.staffMember.findFirst({ where: { tenantId, tenantUserId: userId, leftAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, weeklyMinutes: true } });
    if (!member) return leaveError("no_staff_record", 409);
    await prisma.staffMember.updateMany({ where: { id: member.id, tenantId }, data: { weeklyMinutes } });
    await auditWorkingTime(request, guard.access, "weekly_hours_set", member.id, { userId, before: member.weeklyMinutes, after: weeklyMinutes });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PUT /api/v1/hr/working-time/users/:userId/weekly-hours]", error);
    return leaveError("server_error", 500);
  }
}
