import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission, requireTenantAdmin } from "@/lib/permissions";
import { addRmaAssignment, loadRmaAssignments, RmaPeriodsValidatedError } from "@/lib/rma/assignments";
import { parseRmaInput } from "@/lib/rma/facility";

// ── GET /api/v1/settings/rma ────────────────────────────────────────────────
// The facility's RMA choices, latest effective month first. Read by the administrator, and by the
// users of the monthly form, who are warned when it is not their facility's form.
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const admin = requireTenantAdmin(session);
    const permission = admin.ok ? admin : requireModulePermission(session, "MODULE_RMA3", "read");
    if (!permission.ok) return NextResponse.json({ error: permission.error }, { status: permission.status });
    const tenantId = session?.user?.tenantId;
    if (!tenantId) return NextResponse.json({ error: "A facility account is required" }, { status: 403 });

    const assignments = await loadRmaAssignments(tenantId);
    return NextResponse.json({ data: assignments.map(({ id, category, rmaType, effectiveFrom, createdAt }) => ({ id, category, rmaType, effectiveFrom, createdAt })) });
  } catch (error) {
    console.error("[GET /api/v1/settings/rma]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ── POST /api/v1/settings/rma ───────────────────────────────────────────────
// Body: { category, rmaType, effectiveFrom: "YYYYMM" }. Administrator only: the choice decides what
// is reported to the ministry.
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const permission = requireTenantAdmin(session);
    if (!permission.ok) return NextResponse.json({ error: permission.error }, { status: permission.status });
    const tenantId = session?.user?.tenantId;
    if (!session || !tenantId) return NextResponse.json({ error: "A facility account is required" }, { status: 403 });

    const parsed = parseRmaInput(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const { previous, created } = await addRmaAssignment(tenantId, parsed.value, session.user.id);
    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "rma.assignment_create",
      resourceType: "rma_assignment",
      resourceId: created.id,
      payload: { ...parsed.value, previousCategory: previous?.category ?? null, previousRmaType: previous?.rmaType ?? null },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: { id: created.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof RmaPeriodsValidatedError) return NextResponse.json({ error: "periods_validated", periods: error.periods }, { status: 409 });
    console.error("[POST /api/v1/settings/rma]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
