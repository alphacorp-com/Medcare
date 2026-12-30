import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission } from "@/lib/permissions";
import { isModuleActiveForTenant } from "@/lib/tenant-licensing";
import type { ModuleAction } from "@/types/next-auth";

export const LOGISTICS_MODULE = "MODULE_LOGISTICS";

// Whether the facility runs Logistics (licence), whatever the caller's own rights.
export const isLogisticsActive = (tenantId: string) => isModuleActiveForTenant(tenantId, LOGISTICS_MODULE);

// Guard of every Logistics route (docs/adr/0004). The licence is checked on its own: the module
// permission check lets the facility administrator through, licensed or not.
export async function logisticsGuard(action: ModuleAction) {
  const refuse = (error: string, status: number) => ({ ok: false as const, response: NextResponse.json({ error, success: false }, { status }) });
  const session = await getServerSession(authOptions);
  if (!session?.user) return refuse("Unauthorized", 401);
  const permission = requireModulePermission(session, LOGISTICS_MODULE, action);
  if (!permission.ok) return refuse(permission.error, permission.status);
  const tenantId = session.user.tenantId;
  if (!tenantId) return refuse("A facility account is required", 403);
  if (!(await isLogisticsActive(tenantId))) return refuse("module_not_licensed", 403);
  return { ok: true as const, tenantId, userId: session.user.id };
}
