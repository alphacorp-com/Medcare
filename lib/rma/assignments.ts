import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assignmentFor, rmaBlock, validatedMonthsChanged, type RmaAssignment, type RmaBlock, type RmaInput } from "./facility";

// Reads and writes of the facility's RMA choices. Every query is scoped to the tenant of the
// session, passed by the routes, never one sent by the browser.

const SELECT = { id: true, category: true, rmaType: true, effectiveFrom: true, createdById: true, createdAt: true } as const;

export type StoredRmaAssignment = RmaAssignment & { id: string; createdById: string };

export class RmaPeriodsValidatedError extends Error {
  constructor(public readonly periods: string[]) {
    super("periods_validated");
  }
}

export async function loadRmaAssignments(tenantId: string): Promise<StoredRmaAssignment[]> {
  return prisma.rmaAssignment.findMany({ where: { tenantId }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], select: SELECT });
}

// The choice in force for a month and why its report may not be sent (null = it may).
export async function rmaStatusOf(tenantId: string, period: string): Promise<{ assignment: StoredRmaAssignment | null; block: RmaBlock | null }> {
  const assignment = assignmentFor(await loadRmaAssignments(tenantId), period);
  return { assignment, block: rmaBlock(assignment) };
}

// Records a choice (never updates one: the table is the history). Refused when it would change the
// form of a month already validated: that month must be reopened first, or a later month chosen.
export async function addRmaAssignment(tenantId: string, input: RmaInput, userId: string): Promise<{ previous: StoredRmaAssignment | null; created: StoredRmaAssignment }> {
  return prisma.$transaction(async (tx) => {
    // Two administrators saving at once: one after the other, each checked against the other's choice.
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`rma_assignments:${tenantId}`}))`);
    const [assignments, validated] = await Promise.all([
      tx.rmaAssignment.findMany({ where: { tenantId }, select: SELECT }),
      tx.rma3ManualPeriod.findMany({ where: { tenantId, status: "validated" }, select: { period: true } }),
    ]);
    // Dated after every recorded choice: it wins over one with the same effective month.
    const createdAt = new Date(Math.max(Date.now(), ...assignments.map((a) => a.createdAt.getTime() + 1)));
    const changed = validatedMonthsChanged(assignments, { ...input, createdAt }, validated.map((v) => v.period));
    if (changed.length > 0) throw new RmaPeriodsValidatedError(changed);
    const created = await tx.rmaAssignment.create({ data: { tenantId, ...input, createdById: userId, createdAt }, select: SELECT });
    return { previous: assignmentFor(assignments, input.effectiveFrom), created };
  });
}
