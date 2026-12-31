import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  canSeePrivateDetails,
  canViewLeave,
  carriedOver,
  coverDuring,
  isOwnLeave,
  leaveActionRefusal,
  leaveDaysInYear,
  countLeaveDays,
  periodsOverlap,
  summarizeBalance,
  yearsOf,
  type BalanceSummary,
  type LeaveAction,
  type LeaveRequestInput,
  type LeaveSubject,
  type LeaveViewer,
} from "@/lib/hr/leave";

// Database side of staff leave (docs/adr/0020). Every function takes the facility from the
// caller's session and filters by it; the rules themselves live in lib/hr/leave.ts.

export class LeaveFailure extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly details?: Record<string, unknown>
  ) {
    super(code);
  }
}

type Tx = Prisma.TransactionClient;

const REQUEST_INCLUDE = {
  staffMember: { select: { id: true, fullName: true, cadre: true, departmentId: true, tenantUserId: true } },
  leaveType: { select: { id: true, name: true, confidential: true, requiresDocument: true } },
} satisfies Prisma.LeaveRequestInclude;

type RequestRow = Prisma.LeaveRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

const subjectOf = (row: RequestRow): LeaveSubject => ({
  staffMemberId: row.staffMemberId,
  staffUserId: row.staffMember.tenantUserId,
  departmentId: row.staffMember.departmentId,
});

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// Display names resolved once per response.
export interface LeaveNames {
  users: ReadonlyMap<string, string>;
  departments: ReadonlyMap<string, string>;
}
const NO_NAMES: LeaveNames = { users: new Map(), departments: new Map() };

// What a viewer receives. The reason, and the type when it is confidential, are left out for
// anyone but the person and the deciders: they are removed here, on the server.
export function toLeaveDTO(row: RequestRow, viewer: LeaveViewer, { users: userNames, departments }: LeaveNames = NO_NAMES) {
  const subject = subjectOf(row);
  const privateDetails = canSeePrivateDetails(viewer, subject);
  const typeVisible = privateDetails || !row.leaveType.confidential;
  const allowed = (action: LeaveAction["action"]) => leaveActionRefusal(action, row.status, viewer, subject) === null;
  return {
    id: row.id,
    staff: {
      id: row.staffMember.id,
      fullName: row.staffMember.fullName,
      cadre: row.staffMember.cadre,
      departmentName: row.staffMember.departmentId ? (departments.get(row.staffMember.departmentId) ?? null) : null,
    },
    type: typeVisible ? { id: row.leaveType.id, name: row.leaveType.name, requiresDocument: row.leaveType.requiresDocument } : null,
    startDate: isoDay(row.startDate),
    endDate: isoDay(row.endDate),
    days: row.days,
    status: row.status,
    reason: privateDetails ? row.reason : null,
    isOwn: isOwnLeave(viewer, subject),
    requestedByName: userNames.get(row.requestedById) ?? null,
    headOpinion: row.headOpinion,
    headOpinionNote: row.headOpinionNote,
    headOpinionByName: row.headOpinionById ? (userNames.get(row.headOpinionById) ?? null) : null,
    decidedByName: row.decidedById ? (userNames.get(row.decidedById) ?? null) : null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    documentReceived: privateDetails ? row.documentReceived : null,
    createdAt: row.createdAt.toISOString(),
    allowed: { opinion: allowed("opinion"), approve: allowed("approve"), reject: allowed("reject"), cancel: allowed("cancel") },
  };
}

export type LeaveDTO = ReturnType<typeof toLeaveDTO>;

export async function namesFor(tenantId: string, rows: readonly RequestRow[]): Promise<LeaveNames> {
  const userIds = new Set<string>();
  const departmentIds = new Set<string>();
  for (const row of rows) {
    for (const id of [row.requestedById, row.headOpinionById, row.decidedById]) if (id) userIds.add(id);
    if (row.staffMember.departmentId) departmentIds.add(row.staffMember.departmentId);
  }
  const [users, departments] = await Promise.all([
    userIds.size > 0 ? prisma.tenantUser.findMany({ where: { tenantId, id: { in: [...userIds] } }, select: { id: true, fullName: true } }) : [],
    departmentIds.size > 0 ? prisma.department.findMany({ where: { tenantId, id: { in: [...departmentIds] } }, select: { id: true, name: true } }) : [],
  ]);
  return { users: new Map(users.map((user) => [user.id, user.fullName])), departments: new Map(departments.map((department) => [department.id, department.name])) };
}

// Requests the viewer may see: all of them with `read`, otherwise their own and those of the
// services they head.
function visibleWhere(tenantId: string, viewer: LeaveViewer): Prisma.LeaveRequestWhereInput {
  if (viewer.canRead) return { tenantId };
  const scopes: Prisma.LeaveRequestWhereInput[] = [];
  if (viewer.staffMemberId) scopes.push({ staffMemberId: viewer.staffMemberId });
  if (viewer.headOfDepartmentIds.length > 0) scopes.push({ staffMember: { departmentId: { in: [...viewer.headOfDepartmentIds] } } });
  // No scope at all: match nothing rather than everything.
  return scopes.length > 0 ? { tenantId, OR: scopes } : { tenantId, id: { in: [] } };
}

export interface LeaveListFilter {
  status?: "pending" | "approved" | "rejected" | "cancelled";
  // Requests overlapping [from, to].
  from?: Date;
  to?: Date;
  mineOnly?: boolean;
}

export async function listLeaveRequests(tenantId: string, viewer: LeaveViewer, filter: LeaveListFilter): Promise<LeaveDTO[]> {
  if (filter.mineOnly && !viewer.staffMemberId) return [];
  const rows = await prisma.leaveRequest.findMany({
    where: {
      AND: [
        filter.mineOnly ? { tenantId, staffMemberId: viewer.staffMemberId! } : visibleWhere(tenantId, viewer),
        filter.status ? { status: filter.status } : {},
        filter.from ? { endDate: { gte: filter.from } } : {},
        filter.to ? { startDate: { lte: filter.to } } : {},
      ],
    },
    include: REQUEST_INCLUDE,
    orderBy: [{ startDate: "desc" }, { id: "asc" }],
    take: 500,
  });
  const names = await namesFor(tenantId, rows);
  return rows.map((row) => toLeaveDTO(row, viewer, names));
}

// Serialises everything that reads then writes one person's leave (overlap, balance).
async function lockStaffMember(tx: Tx, staffMemberId: string) {
  await tx.$queryRaw`SELECT id FROM "tenant_template"."staff_members" WHERE id = ${staffMemberId}::uuid FOR UPDATE`;
}

// Balance of one person for one type and one year, read inside the caller's transaction.
async function balanceIn(tx: Tx, staffMemberId: string, type: { id: string; annualDays: number | null }, year: number, excludeRequestId?: string): Promise<BalanceSummary> {
  const [override, requests] = await Promise.all([
    tx.leaveBalance.findUnique({ where: { staffMemberId_leaveTypeId_year: { staffMemberId, leaveTypeId: type.id, year } }, select: { entitledDays: true, carriedDays: true } }),
    tx.leaveRequest.findMany({
      where: {
        staffMemberId,
        leaveTypeId: type.id,
        status: { in: ["pending", "approved"] },
        startDate: { lte: new Date(Date.UTC(year, 11, 31)) },
        endDate: { gte: new Date(Date.UTC(year, 0, 1)) },
        ...(excludeRequestId ? { id: { not: excludeRequestId } } : {}),
      },
      select: { startDate: true, endDate: true, dayCount: true, status: true },
    }),
  ]);
  return summarizeBalance(type.annualDays, override, requests, year);
}

export async function createLeaveRequest(tenantId: string, viewer: LeaveViewer, input: LeaveRequestInput) {
  const staffMemberId = input.staffMemberId ?? viewer.staffMemberId;
  if (!staffMemberId) throw new LeaveFailure("no_staff_record", 409);
  // Filing for someone else needs the `create` right.
  if (staffMemberId !== viewer.staffMemberId && !viewer.canCreate) throw new LeaveFailure("forbidden", 403);

  const [staff, type] = await Promise.all([
    prisma.staffMember.findFirst({ where: { id: staffMemberId, tenantId, leftAt: null }, select: { id: true } }),
    prisma.leaveType.findFirst({ where: { id: input.leaveTypeId, tenantId, isActive: true }, select: { id: true, annualDays: true, dayCount: true } }),
  ]);
  if (!staff) throw new LeaveFailure("invalid_staff", 400);
  if (!type) throw new LeaveFailure("invalid_type", 400);

  const days = countLeaveDays(input.startDate, input.endDate, type.dayCount);
  // A period made of Sundays only, for a type counted in working days.
  if (days === 0) throw new LeaveFailure("no_days", 400);

  const created = await prisma.$transaction(async (tx) => {
    await lockStaffMember(tx, staff.id);

    const active = await tx.leaveRequest.findMany({
      where: { staffMemberId: staff.id, status: { in: ["pending", "approved"] }, startDate: { lte: input.endDate }, endDate: { gte: input.startDate } },
      select: { startDate: true, endDate: true },
    });
    if (active.some((other) => periodsOverlap(other.startDate, other.endDate, input.startDate, input.endDate))) throw new LeaveFailure("overlap", 409);

    for (const year of yearsOf(input.startDate, input.endDate)) {
      const balance = await balanceIn(tx, staff.id, type, year);
      const needed = leaveDaysInYear(input.startDate, input.endDate, type.dayCount, year);
      if (balance.remaining !== null && needed > balance.remaining) throw new LeaveFailure("insufficient_balance", 409, { year, needed, remaining: Math.max(0, balance.remaining) });
    }

    return tx.leaveRequest.create({
      data: {
        tenantId,
        staffMemberId: staff.id,
        leaveTypeId: type.id,
        startDate: input.startDate,
        endDate: input.endDate,
        days,
        dayCount: type.dayCount,
        reason: input.reason,
        requestedById: viewer.userId,
      },
      include: REQUEST_INCLUDE,
    });
  });
  return created;
}

export async function loadLeaveRequest(tenantId: string, viewer: LeaveViewer, id: string): Promise<RequestRow> {
  const row = await prisma.leaveRequest.findFirst({ where: { id, tenantId }, include: REQUEST_INCLUDE });
  // Same answer whether it does not exist or is not the viewer's to see.
  if (!row || !canViewLeave(viewer, subjectOf(row))) throw new LeaveFailure("not_found", 404);
  return row;
}

export async function leaveDetail(tenantId: string, viewer: LeaveViewer, id: string) {
  const row = await loadLeaveRequest(tenantId, viewer, id);
  const names = await namesFor(tenantId, [row]);
  return { ...toLeaveDTO(row, viewer, names), cover: await coverFor(tenantId, row) };
}

// Colleagues of the same cadre in the same service, and how many are already away. Null when
// the person has no service: there is no team to count.
async function coverFor(tenantId: string, row: RequestRow) {
  const departmentId = row.staffMember.departmentId;
  if (!departmentId) return null;
  const colleagues = await prisma.staffMember.findMany({
    where: { tenantId, departmentId, cadre: row.staffMember.cadre, inPost: true, leftAt: null, id: { not: row.staffMemberId } },
    select: {
      id: true,
      leaveRequests: { where: { status: "approved", startDate: { lte: row.endDate }, endDate: { gte: row.startDate } }, select: { startDate: true, endDate: true } },
    },
  });
  return coverDuring(colleagues.map((colleague) => ({ staffMemberId: colleague.id, leaves: colleague.leaveRequests })), row.startDate, row.endDate);
}

const REFUSAL_STATUS = { forbidden: 403, own_request: 403, not_pending: 409, not_cancellable: 409 } as const;

// Applies an opinion, a decision or a cancellation. The right is checked again inside the
// transaction, on the state read under lock. Returns the updated row and the status it had.
export async function actOnLeaveRequest(tenantId: string, viewer: LeaveViewer, id: string, action: LeaveAction) {
  // Visibility first: someone who may not see the request learns nothing about it.
  const seen = await loadLeaveRequest(tenantId, viewer, id);

  return prisma.$transaction(async (tx) => {
    await lockStaffMember(tx, seen.staffMemberId);
    const row = await tx.leaveRequest.findFirst({ where: { id, tenantId }, include: REQUEST_INCLUDE });
    if (!row) throw new LeaveFailure("not_found", 404);
    const refusal = leaveActionRefusal(action.action, row.status, viewer, subjectOf(row));
    if (refusal) throw new LeaveFailure(refusal, REFUSAL_STATUS[refusal]);

    const now = new Date();
    let data: Prisma.LeaveRequestUncheckedUpdateInput;
    let shiftsMarked = 0;
    switch (action.action) {
      case "opinion":
        data = { headOpinion: action.opinion, headOpinionNote: action.note, headOpinionById: viewer.userId, headOpinionAt: now };
        break;
      case "reject":
        data = { status: "rejected", decisionNote: action.note, decidedById: viewer.userId, decidedAt: now };
        break;
      case "cancel":
        data = { status: "cancelled", cancelledById: viewer.userId, cancelledAt: now, ...(action.note ? { decisionNote: action.note } : {}) };
        break;
      case "approve": {
        // The balance may have been lowered since the request was made.
        const type = await tx.leaveType.findUniqueOrThrow({ where: { id: row.leaveTypeId }, select: { id: true, annualDays: true } });
        for (const year of yearsOf(row.startDate, row.endDate)) {
          const balance = await balanceIn(tx, row.staffMemberId, type, year, row.id);
          const needed = leaveDaysInYear(row.startDate, row.endDate, row.dayCount, year);
          if (balance.remaining !== null && needed > balance.remaining) throw new LeaveFailure("insufficient_balance", 409, { year, needed, remaining: Math.max(0, balance.remaining) });
        }
        data = { status: "approved", decisionNote: action.note, documentReceived: action.documentReceived, decidedById: viewer.userId, decidedAt: now };
        // The roster follows: shifts already planned in the period become absences.
        if (row.staffMember.tenantUserId) {
          const marked = await tx.schedule.updateMany({
            where: { tenantId, userId: row.staffMember.tenantUserId, date: { gte: row.startDate, lte: row.endDate }, status: { notIn: ["absent", "replaced"] } },
            data: { status: "absent", notes: "Congé accordé" },
          });
          shiftsMarked = marked.count;
        }
        break;
      }
    }
    const updated = await tx.leaveRequest.update({ where: { id: row.id }, data, include: REQUEST_INCLUDE });
    return { row: updated, previousStatus: row.status, shiftsMarked };
  });
}

// ── Balances ─────────────────────────────────────────────────────────────────

export interface StaffBalance {
  typeId: string;
  typeName: string;
  // The type reveals something private: callers hide it from those who do not decide.
  confidential: boolean;
  summary: BalanceSummary;
}

// Balances of the given people for one year, for every active type (and any inactive type
// they still have days on). One query per table, whatever the number of people.
export async function loadBalances(tenantId: string, staffMemberIds: readonly string[], year: number): Promise<Map<string, StaffBalance[]>> {
  const result = new Map<string, StaffBalance[]>();
  if (staffMemberIds.length === 0) return result;
  const ids = [...staffMemberIds];
  const [types, overrides, requests] = await Promise.all([
    prisma.leaveType.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, annualDays: true, isActive: true, confidential: true } }),
    prisma.leaveBalance.findMany({ where: { tenantId, year, staffMemberId: { in: ids } }, select: { staffMemberId: true, leaveTypeId: true, entitledDays: true, carriedDays: true } }),
    prisma.leaveRequest.findMany({
      where: { tenantId, staffMemberId: { in: ids }, status: { in: ["pending", "approved"] }, startDate: { lte: new Date(Date.UTC(year, 11, 31)) }, endDate: { gte: new Date(Date.UTC(year, 0, 1)) } },
      select: { staffMemberId: true, leaveTypeId: true, startDate: true, endDate: true, dayCount: true, status: true },
    }),
  ]);
  const key = (staffMemberId: string, typeId: string) => `${staffMemberId}:${typeId}`;
  const overrideBy = new Map(overrides.map((row) => [key(row.staffMemberId, row.leaveTypeId), row]));
  const requestsBy = new Map<string, typeof requests>();
  for (const request of requests) {
    const list = requestsBy.get(key(request.staffMemberId, request.leaveTypeId)) ?? [];
    list.push(request);
    requestsBy.set(key(request.staffMemberId, request.leaveTypeId), list);
  }
  for (const staffMemberId of ids) {
    const balances: StaffBalance[] = [];
    for (const type of types) {
      const summary = summarizeBalance(type.annualDays, overrideBy.get(key(staffMemberId, type.id)) ?? null, requestsBy.get(key(staffMemberId, type.id)) ?? [], year);
      if (type.isActive || summary.approved + summary.pending > 0) balances.push({ typeId: type.id, typeName: type.name, confidential: type.confidential, summary });
    }
    result.set(staffMemberId, balances);
  }
  return result;
}

// Opens `fromYear + 1` for everyone still in post: the unused days of `fromYear` are carried,
// capped by each type. Safe to run again: it rewrites the same rows, and keeps an entitlement
// already set by hand for the new year.
export async function carryOverBalances(tenantId: string, userId: string, fromYear: number): Promise<number> {
  const [types, staff] = await Promise.all([
    prisma.leaveType.findMany({ where: { tenantId, isActive: true, annualDays: { not: null }, carryOverMaxDays: { gt: 0 } }, select: { id: true, annualDays: true, carryOverMaxDays: true } }),
    prisma.staffMember.findMany({ where: { tenantId, inPost: true, leftAt: null }, select: { id: true } }),
  ]);
  if (types.length === 0 || staff.length === 0) return 0;
  const balances = await loadBalances(tenantId, staff.map((member) => member.id), fromYear);
  let written = 0;
  await prisma.$transaction(async (tx) => {
    for (const member of staff) {
      for (const type of types) {
        const summary = balances.get(member.id)?.find((balance) => balance.typeId === type.id)?.summary;
        if (!summary) continue;
        const carriedDays = carriedOver(summary, type.carryOverMaxDays);
        const where = { staffMemberId_leaveTypeId_year: { staffMemberId: member.id, leaveTypeId: type.id, year: fromYear + 1 } };
        const existing = await tx.leaveBalance.findUnique({ where, select: { id: true } });
        if (!existing && carriedDays === 0) continue;
        await tx.leaveBalance.upsert({
          where,
          update: { carriedDays, updatedById: userId },
          create: { tenantId, staffMemberId: member.id, leaveTypeId: type.id, year: fromYear + 1, entitledDays: type.annualDays!, carriedDays, updatedById: userId },
        });
        written++;
      }
    }
  });
  return written;
}
