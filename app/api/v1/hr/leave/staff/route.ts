import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";

// ── GET /api/v1/hr/leave/staff ──────────────────────────────────────────────
// People a request can be filed for: MODULE_HR create. Names, cadre and service only (the
// full register stays with the administrators).
export async function GET() {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, viewer } = guard.access;
  if (!viewer.canCreate) return leaveError("forbidden", 403);
  const staff = await prisma.staffMember.findMany({
    where: { tenantId, leftAt: null },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, cadre: true, departmentId: true },
  });
  return NextResponse.json({ success: true, data: staff });
}
