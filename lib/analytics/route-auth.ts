import { NextResponse } from "next/server";
import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/lib/auth";
import { AnalyticsError, type AnalyticsErrorCode } from "@/lib/analytics/errors";
import { hasModulePermission, requireModulePermission } from "@/lib/permissions";
import type { ModuleAction } from "@/types/next-auth";

// Shared guard of the "Data and trends" routes: signed in, MODULE_ANALYTICS for `action`
// (administrators pass), attached to a facility. The facility always comes from the
// session, never from the request.

export interface AnalyticsAccess {
  session: Session;
  tenantId: string;
  userId: string;
  // Holder of MODULE_HIV: may see sensitive diagnoses in series and aggregated exports.
  canSeeSensitive: boolean;
}

type Guarded = { ok: true; access: AnalyticsAccess } | { ok: false; response: NextResponse };

export async function requireAnalyticsAccess(action: ModuleAction): Promise<Guarded> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const permCheck = requireModulePermission(session, "MODULE_ANALYTICS", action);
  if (!permCheck.ok) return { ok: false, response: NextResponse.json({ error: permCheck.error }, { status: permCheck.status }) };
  const tenantId = session.user.tenantId;
  if (!tenantId) return { ok: false, response: NextResponse.json({ error: "A facility account is required" }, { status: 403 }) };
  return {
    ok: true,
    access: { session, tenantId, userId: session.user.id, canSeeSensitive: hasModulePermission(session, "MODULE_HIV", "read") },
  };
}

export const analyticsError = (code: AnalyticsErrorCode, status: number) => NextResponse.json({ error: code, code }, { status });

// Known business errors become their status and code; anything else is logged and hidden.
export function errorResponse(error: unknown, context: string): NextResponse {
  if (error instanceof AnalyticsError) return analyticsError(error.code, error.status);
  console.error(`[analytics] ${context}`, error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
