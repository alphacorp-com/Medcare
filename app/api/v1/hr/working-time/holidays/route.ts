import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { parseHoliday } from "@/lib/hr/working-time";
import { auditWorkingTime } from "@/lib/hr/working-time-service";

// ── POST /api/v1/hr/working-time/holidays ───────────────────────────────────
// Add a public holiday of the facility. Administrators only.
export async function POST(request: Request) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId, userId, isAdmin } = guard.access;
    if (!isAdmin) return leaveError("forbidden", 403);
    const parsed = parseHoliday(await request.json().catch(() => null));
    if (!parsed.ok) return leaveError(parsed.error, 400);

    const created = await prisma.publicHoliday.create({ data: { tenantId, date: new Date(`${parsed.value.date}T00:00:00.000Z`), name: parsed.value.name, createdById: userId }, select: { id: true } });
    await auditWorkingTime(request, guard.access, "holiday_added", created.id, { date: parsed.value.date });
    return NextResponse.json({ success: true, data: { id: created.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return leaveError("holiday_exists", 409);
    console.error("[POST /api/v1/hr/working-time/holidays]", error);
    return leaveError("server_error", 500);
  }
}
