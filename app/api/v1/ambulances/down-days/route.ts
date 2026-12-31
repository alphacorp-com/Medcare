import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { FACILITY_TIME_ZONE } from "@/lib/maternity/input";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { ambulanceDownDays } from "@/lib/transport/ambulance";
import { refuse } from "@/lib/transport/route";

// GET /api/v1/ambulances/down-days?period=YYYYMM — days of the month on which the facility had
// ambulances but none in service, counted from the dated status changes. It is a proposal for
// the RMA3's manual indicator VI.4-004: the person filling the report keeps the last word.
// `days` is null when no ambulance was ever registered. Open to whoever fills the RMA3 or
// reads the stays.
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const rma = requireModulePermission(session, "MODULE_RMA3", "read");
    const stays = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!rma.ok && !stays.ok) return NextResponse.json({ error: rma.error }, { status: rma.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);

    const period = new URL(request.url).searchParams.get("period") ?? "";
    const month = Number(period.slice(4, 6));
    if (!/^\d{6}$/.test(period) || month < 1 || month > 12) return refuse("invalid_period");
    // Every change up to the end of the month: a state set earlier carries over.
    const monthEnd = new Date(Date.UTC(Number(period.slice(0, 4)), month, 2));
    const changes = await prisma.ambulanceStatusChange.findMany({
      where: { tenantId, changedAt: { lt: monthEnd } },
      select: { ambulanceId: true, status: true, changedAt: true },
    });
    return NextResponse.json({ data: { period, days: ambulanceDownDays(changes, period, new Date(), FACILITY_TIME_ZONE) }, success: true });
  } catch (error) {
    console.error("[GET /api/v1/ambulances/down-days]", error);
    return NextResponse.json({ error: "Failed to count the days", success: false }, { status: 500 });
  }
}
