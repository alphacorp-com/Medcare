import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseYear } from "@/lib/hr/leave";
import { leaveGuard, leaveError } from "@/lib/hr/leave-access";
import { leaveFailureResponse } from "@/lib/hr/leave-http";
import { listLeaveRequests, loadBalances } from "@/lib/hr/leave-service";

// ── GET /api/v1/hr/leave/me?year= ───────────────────────────────────────────
// The caller's own staff record, balances and requests, and what they may do on the page.
// `staff` is null when their account is not linked to the staff register: they cannot ask
// for a leave until an administrator links it.
export async function GET(request: Request) {
  const guard = await leaveGuard();
  if (!guard.ok) return guard.response;
  const { tenantId, viewer, isAdmin, canUpdate } = guard.access;
  const today = new Date();
  const year = parseYear(new URL(request.url).searchParams.get("year") ?? today.getUTCFullYear(), today);
  if (year === null) return leaveError("invalid_year", 400);
  try {
    const staff = viewer.staffMemberId
      ? await prisma.staffMember.findFirst({ where: { id: viewer.staffMemberId, tenantId }, select: { id: true, fullName: true, cadre: true, departmentId: true } })
      : null;
    const [balances, requests] = await Promise.all([
      staff ? loadBalances(tenantId, [staff.id], year) : null,
      listLeaveRequests(tenantId, viewer, { mineOnly: true, from: new Date(Date.UTC(year, 0, 1)), to: new Date(Date.UTC(year, 11, 31)) }),
    ]);
    return NextResponse.json({
      success: true,
      data: {
        year,
        staff,
        balances: staff ? (balances?.get(staff.id) ?? []) : [],
        requests,
        rights: {
          seeTeam: viewer.canRead || viewer.headOfDepartmentIds.length > 0,
          seeBalances: viewer.canRead,
          fileForOthers: viewer.canCreate,
          setBalances: canUpdate,
          manageTypes: isAdmin,
        },
      },
    });
  } catch (error) {
    return leaveFailureResponse(error, "GET me");
  }
}
