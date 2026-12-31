import { NextResponse } from "next/server";
import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission, requireTenantAdmin } from "@/lib/permissions";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const refuse = (code: string, status = 400) => NextResponse.json({ error: code, code, success: false }, { status });

type Access = "read" | "create" | "update" | "admin";
type Gate = { ok: true; session: Session; tenantId: string; userId: string } | { ok: false; response: NextResponse };

// Referrals and ambulances are part of the patient's journey: same rights as the stays
// (MODULE_CORE_PATIENT). Registering a vehicle is the administrator's.
export async function transportGate(access: Access): Promise<Gate> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const check = access === "admin" ? requireTenantAdmin(session) : requireModulePermission(session, "MODULE_CORE_PATIENT", access);
  if (!check.ok) return { ok: false, response: NextResponse.json({ error: check.error }, { status: check.status }) };
  if (!session.user.tenantId) return { ok: false, response: refuse("facility_required", 403) };
  return { ok: true, session, tenantId: session.user.tenantId, userId: session.user.id };
}
