import type { Session } from "next-auth";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { confidentialNotesReadByOthers, redactConfidentialNotes, type NoteViewer } from "./confidential-notes";

// The right is read from the database on every request, not from the session: removing it from
// a role takes effect at once. isSystemAdmin is deliberately not looked at (docs/adr/0008).
export async function loadNoteViewer(session: Session, tenantId: string): Promise<NoteViewer> {
  const user = await prisma.tenantUser.findFirst({
    where: { id: session.user.id, tenantId, isActive: true },
    select: { role: { select: { canReadConfidentialNotes: true } } },
  });
  return { userId: session.user.id, canReadConfidential: user?.role.canReadConfidentialNotes === true };
}

// Notes as this user may see them. Reading someone else's confidential note is audited.
export async function notesForViewer<T extends { id: string; authorId: string; isConfidential: boolean }>(
  request: Request,
  session: Session,
  tenantId: string,
  patientId: string,
  notes: T[]
) {
  if (!notes.some((note) => note.isConfidential)) return redactConfidentialNotes(notes, { userId: session.user.id, canReadConfidential: false });
  const viewer = await loadNoteViewer(session, tenantId);
  const disclosed = confidentialNotesReadByOthers(notes, viewer);
  if (disclosed.length > 0) {
    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "medical_record.confidential_read",
      resourceType: "patient",
      resourceId: patientId,
      payload: { noteIds: disclosed },
      ...extractRequestMeta(request.headers),
    });
  }
  return redactConfidentialNotes(notes, viewer);
}
