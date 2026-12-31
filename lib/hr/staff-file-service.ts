import type { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { photoVersionOf } from "@/lib/photos-http";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { leaveError, leaveGuard, type LeaveAccess } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { canEditContact, canManageFile, canViewFile, fileDeadlines, isOwnFile, verifyRefusal, type Deadline, type FileViewer } from "@/lib/hr/staff-file";

// Staff file (docs/adr/0021): database access shared by the routes under
// /api/v1/hr/staff-files. Every query is filtered by the facility of the session.

export const fileViewerOf = (access: LeaveAccess): FileViewer => ({
  staffMemberId: access.viewer.staffMemberId,
  canRead: access.viewer.canRead,
  canUpdate: access.canUpdate,
  canVerify: access.viewer.canDecide,
});

const dayOf = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);
const deadlineDTO = (deadline: Deadline) => ({ ...deadline, date: dayOf(deadline.date) });
export const todayUTC = (): Date => new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

type Opened = { ok: true; access: LeaveAccess; viewer: FileViewer; staffMemberId: string } | { ok: false; response: NextResponse };

// Guard of every route that works on one file: signed in, same facility, and allowed to see
// this very file. A file one may not see answers like one that does not exist.
export async function openStaffFile(staffMemberId: string): Promise<Opened> {
  const guard = await leaveGuard();
  if (!guard.ok) return guard;
  const viewer = fileViewerOf(guard.access);
  if (!UUID_RE.test(staffMemberId) || !canViewFile(viewer, staffMemberId)) return { ok: false, response: leaveError("not_found", 404) };
  const staff = await prisma.staffMember.findFirst({ where: { id: staffMemberId, tenantId: guard.access.tenantId }, select: { id: true } });
  if (!staff) return { ok: false, response: leaveError("not_found", 404) };
  return { ok: true, access: guard.access, viewer, staffMemberId: staff.id };
}

// Everything but the file itself: the content is only ever read by the content route.
export const DOCUMENT_METADATA = {
  id: true, title: true, category: true, fileName: true, mimeType: true, sizeBytes: true, uploadedById: true, createdAt: true,
  removedAt: true, removedById: true, removeReason: true,
} as const;

export async function loadStaffFile(tenantId: string, staffMemberId: string, viewer: FileViewer) {
  const staff = await prisma.staffMember.findFirst({
    where: { id: staffMemberId, tenantId },
    select: {
      id: true, fullName: true, cadre: true, inPost: true, hiredAt: true, leftAt: true, tenantUserId: true, departmentId: true,
      matricule: true, phone: true, emergencyContactName: true, emergencyContactPhone: true, emergencyContactRelation: true,
      contracts: { orderBy: { startDate: "desc" } },
      credentials: { orderBy: [{ kind: "asc" }, { issuedOn: "desc" }] },
      documents: { orderBy: { createdAt: "desc" }, select: DOCUMENT_METADATA },
    },
  });
  if (!staff) return null;

  const userIds = [...new Set([...staff.credentials.map((c) => c.verifiedById), ...staff.documents.flatMap((d) => [d.uploadedById, d.removedById])].filter((id): id is string => Boolean(id)))];
  const [users, department, photoVersion] = await Promise.all([
    userIds.length ? prisma.tenantUser.findMany({ where: { tenantId, id: { in: userIds } }, select: { id: true, fullName: true } }) : [],
    staff.departmentId ? prisma.department.findFirst({ where: { id: staff.departmentId, tenantId }, select: { name: true } }) : null,
    photoVersionOf({ tenantId, subjectType: "staff", subjectId: staff.id }),
  ]);
  const nameOf = new Map(users.map((user) => [user.id, user.fullName]));
  const own = isOwnFile(viewer, staff.id);

  return {
    staff: {
      id: staff.id, fullName: staff.fullName, cadre: staff.cadre, inPost: staff.inPost, hiredAt: dayOf(staff.hiredAt), leftAt: dayOf(staff.leftAt),
      hasAccount: staff.tenantUserId !== null, departmentName: department?.name ?? null,
      matricule: staff.matricule, phone: staff.phone, emergencyContactName: staff.emergencyContactName,
      emergencyContactPhone: staff.emergencyContactPhone, emergencyContactRelation: staff.emergencyContactRelation,
      photoVersion,
    },
    contracts: staff.contracts.map((c) => ({ id: c.id, kind: c.kind, position: c.position, startDate: dayOf(c.startDate), endDate: dayOf(c.endDate), reference: c.reference, notes: c.notes })),
    credentials: staff.credentials.map((c) => ({
      id: c.id, kind: c.kind, title: c.title, issuer: c.issuer, reference: c.reference, issuedOn: dayOf(c.issuedOn), expiresOn: dayOf(c.expiresOn),
      verifiedAt: c.verifiedAt, verifiedByName: c.verifiedById ? nameOf.get(c.verifiedById) ?? null : null,
    })),
    documents: staff.documents.map((d) => ({
      id: d.id, title: d.title, category: d.category, fileName: d.fileName, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: d.createdAt,
      uploadedByName: nameOf.get(d.uploadedById) ?? null, removedAt: d.removedAt, removeReason: d.removeReason,
      removedByName: d.removedById ? nameOf.get(d.removedById) ?? null : null,
    })),
    deadlines: fileDeadlines(staff.contracts, staff.credentials, todayUTC()).map(deadlineDTO),
    isOwn: own,
    rights: {
      editContact: canEditContact(viewer, staff.id),
      setMatricule: viewer.canUpdate,
      manage: canManageFile(viewer),
      verify: verifyRefusal(viewer, staff.id) === null,
    },
  };
}

// Everyone still in the facility, with what is coming up in each file. MODULE_HR read.
export async function listStaffFiles(tenantId: string) {
  const [staff, departments] = await Promise.all([
    prisma.staffMember.findMany({
      where: { tenantId, leftAt: null },
      orderBy: { fullName: "asc" },
      select: {
        id: true, fullName: true, cadre: true, inPost: true, departmentId: true, matricule: true, phone: true, emergencyContactName: true,
        contracts: { select: { id: true, kind: true, position: true, startDate: true, endDate: true } },
        credentials: { select: { id: true, kind: true, title: true, expiresOn: true } },
        _count: { select: { documents: { where: { removedAt: null } } } },
      },
    }),
    prisma.department.findMany({ where: { tenantId }, select: { id: true, name: true } }),
  ]);
  const departmentName = new Map(departments.map((department) => [department.id, department.name]));
  const today = todayUTC();
  return staff.map((member) => {
    const current = [...member.contracts].sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0];
    return {
      id: member.id, fullName: member.fullName, cadre: member.cadre, inPost: member.inPost, matricule: member.matricule,
      departmentName: member.departmentId ? departmentName.get(member.departmentId) ?? null : null,
      contract: current ? { kind: current.kind, position: current.position, endDate: dayOf(current.endDate) } : null,
      credentials: member.credentials.length,
      documents: member._count.documents,
      // What the file still lacks, for the "to complete" hint of the list.
      missing: { contract: !current, phone: !member.phone, emergencyContact: !member.emergencyContactName },
      deadlines: fileDeadlines(member.contracts, member.credentials, today).map(deadlineDTO),
    };
  });
}

// One line of the audit trail. The payload carries identifiers and kinds, never the content
// of the file (phone numbers, references, titles).
export async function auditStaffFile(request: Request, access: LeaveAccess, action: string, staffMemberId: string, resourceId: string, payload: Record<string, unknown> = {}) {
  await recordAuditEvent({
    tenantId: access.tenantId,
    actorId: access.userId,
    actorType: "tenant_user",
    action: `hr.${action}`,
    resourceType: "staff_file",
    resourceId,
    payload: { staffMemberId, ...payload },
    ...extractRequestMeta(request.headers),
  });
}
