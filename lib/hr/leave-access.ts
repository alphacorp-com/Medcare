import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { isModuleActiveForTenant } from "@/lib/tenant-licensing";
import type { LeaveViewer } from "@/lib/hr/leave";

// Guard of the leave routes (docs/adr/0020). Every signed-in member of a facility that has
// the Planning module may reach them: what each one may see or do is then decided from
// `viewer`, never from the request. MODULE_HR (a sub-module of Planning) grants `read` (every
// request and balance), `create` (file a request for someone), `update` (balances) and
// `validate` (decide).

export const HR_MODULE = "MODULE_HR";

export interface LeaveAccess {
  tenantId: string;
  userId: string;
  isAdmin: boolean;
  canUpdate: boolean;
  viewer: LeaveViewer;
}

type Guarded = { ok: true; access: LeaveAccess } | { ok: false; response: NextResponse };

export const leaveError = (code: string, status: number, details?: Record<string, unknown>) =>
  NextResponse.json({ error: code, code, success: false, ...(details ? { details } : {}) }, { status });

export async function leaveGuard(): Promise<Guarded> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false, response: leaveError("unauthorized", 401) };
  const tenantId = session.user.tenantId;
  if (!tenantId) return { ok: false, response: leaveError("facility_required", 403) };
  if (!(await isModuleActiveForTenant(tenantId, "MODULE_PLANNING"))) return { ok: false, response: leaveError("module_inactive", 403) };

  const userId = session.user.id;
  const [ownRecord, headed] = await Promise.all([
    // The oldest record still in the facility, should an account be linked twice by mistake.
    prisma.staffMember.findFirst({ where: { tenantId, tenantUserId: userId, leftAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } }),
    prisma.department.findMany({ where: { tenantId, headId: userId, isActive: true }, select: { id: true } }),
  ]);

  return {
    ok: true,
    access: {
      tenantId,
      userId,
      isAdmin: session.user.isSystemAdmin === true,
      canUpdate: hasModulePermission(session, HR_MODULE, "update"),
      viewer: {
        userId,
        staffMemberId: ownRecord?.id ?? null,
        canRead: hasModulePermission(session, HR_MODULE, "read"),
        canCreate: hasModulePermission(session, HR_MODULE, "create"),
        canDecide: hasModulePermission(session, HR_MODULE, "validate"),
        headOfDepartmentIds: headed.map((department) => department.id),
      },
    },
  };
}
