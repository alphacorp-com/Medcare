import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError, leaveGuard } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { adjustRefusal, exceedsBalance, parseAdjustment } from "@/lib/hr/working-time";
import { auditWorkingTime, buildCounters, loadRules, timeViewerOf, todayDay } from "@/lib/hr/working-time-service";

// ── POST /api/v1/hr/working-time/users/:userId/adjustments ──────────────────
// Record rest taken in return for overtime, overtime paid, or a signed correction.
// MODULE_HR update, never on one's own counter. Rest and pay cannot exceed the counter.
export async function POST(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const guard = await leaveGuard();
    if (!guard.ok) return guard.response;
    const { tenantId } = guard.access;
    const { userId } = await params;
    if (!UUID_RE.test(userId)) return leaveError("not_found", 404);
    const refusal = adjustRefusal(timeViewerOf(guard.access), userId);
    if (refusal) return leaveError(refusal, 403);
    const rules = await loadRules(tenantId);
    if (!rules) return leaveError("not_configured", 409);
    const today = todayDay();
    const parsed = parseAdjustment(await request.json().catch(() => null), rules, today);
    if (!parsed.ok) return leaveError(parsed.error, 400);
    const input = parsed.value;

    const result = await prisma.$transaction(async (tx) => {
      // The account's line is locked: two movements recorded at once are checked one after
      // the other against the counter.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "tenant_template"."tenant_users" WHERE id = ${userId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      if (locked.length === 0) return { error: "not_found" as const };
      const counters = await buildCounters(tenantId, rules, today.slice(0, 7), today, userId);
      const balance = counters?.[0]?.balance ?? 0;
      if (exceedsBalance(input, balance)) return { error: "insufficient_balance" as const, balance };
      const created = await tx.timeAdjustment.create({
        data: { tenantId, userId, kind: input.kind, minutes: input.minutes, date: new Date(`${input.date}T00:00:00.000Z`), note: input.note, createdById: guard.access.userId },
        select: { id: true },
      });
      return { id: created.id };
    });
    if ("error" in result) {
      return result.error === "not_found" ? leaveError("not_found", 404) : leaveError("insufficient_balance", 409, { balance: result.balance });
    }
    await auditWorkingTime(request, guard.access, "time_adjustment_recorded", result.id, { userId, kind: input.kind, minutes: input.minutes, date: input.date });
    return NextResponse.json({ success: true, data: { id: result.id } }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/hr/working-time/users/:userId/adjustments]", error);
    return leaveError("server_error", 500);
  }
}
