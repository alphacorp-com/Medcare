import prisma from "@/lib/prisma";

export interface ScheduleConflict {
  scheduleId: string;
  shiftType: string;
  status: string;
}

/**
 * Any other shift the same user already has on that date is a soft conflict —
 * a "replaced" row doesn't count, since someone else is actually covering it.
 */
export async function findScheduleConflicts(
  userId: string,
  date: Date,
  excludeId?: string
): Promise<ScheduleConflict[]> {
  const existing = await prisma.schedule.findMany({
    where: {
      userId,
      date,
      status: { not: "replaced" },
      id: excludeId ? { not: excludeId } : undefined,
    },
  });

  return existing.map((s) => ({ scheduleId: s.id, shiftType: s.shiftType, status: s.status }));
}

// A granted leave covering that day (docs/adr/0020). The person is found through the staff
// record linked to their account; an account linked to no record is never "on leave".
export async function isOnGrantedLeave(tenantId: string, userId: string, date: Date): Promise<boolean> {
  const leave = await prisma.leaveRequest.findFirst({
    where: { tenantId, status: "approved", startDate: { lte: date }, endDate: { gte: date }, staffMember: { tenantUserId: userId } },
    select: { id: true },
  });
  return leave !== null;
}
