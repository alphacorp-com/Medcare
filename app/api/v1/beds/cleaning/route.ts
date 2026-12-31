import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";

// ── GET /api/v1/beds/cleaning ───────────────────────────────────────────────
// Beds a patient has left and that wait for cleaning, longest wait first.
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.tenantId) {
      return NextResponse.json({ error: "Unauthorized", success: false }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_ADMISSION", "read");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error, success: false }, { status: permCheck.status });
    }
    const tenantId = session.user.tenantId;

    const beds = await prisma.bed.findMany({
      where: { tenantId, isActive: true, status: "cleaning" },
      select: { id: true, code: true, label: true, departmentId: true, cleaningSince: true },
      // Unknown start (set by hand in the settings) sorts last.
      orderBy: [{ cleaningSince: { sort: "asc", nulls: "last" } }, { code: "asc" }],
    });
    const departments = await prisma.department.findMany({
      where: { tenantId, id: { in: Array.from(new Set(beds.map((bed) => bed.departmentId))) } },
      select: { id: true, name: true },
    });
    const departmentName = new Map(departments.map((department) => [department.id, department.name]));

    return NextResponse.json({
      success: true,
      data: beds.map((bed) => ({
        id: bed.id,
        code: bed.code,
        label: bed.label,
        departmentName: departmentName.get(bed.departmentId) ?? null,
        cleaningSince: bed.cleaningSince?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    console.error("[GET /api/v1/beds/cleaning]", error);
    return NextResponse.json({ error: "Failed to load beds", success: false }, { status: 500 });
  }
}
