// Confidential notes (docs/adr/0008). Pure: no database, usable from the screens.
// A note marked confidential by its author is read by that author and by the roles granted
// "read confidential notes". Everyone else sees that it exists (date, author, type), never
// its title or content. Administrators get no bypass.

export interface NoteViewer {
  userId: string;
  canReadConfidential: boolean;
}

interface NoteLike {
  id: string;
  authorId: string;
  isConfidential: boolean;
}

export function canReadNote(note: NoteLike, viewer: NoteViewer): boolean {
  return !note.isConfidential || note.authorId === viewer.userId || viewer.canReadConfidential;
}

// What a reader without the right receives in place of the note's text.
const HIDDEN = { title: null, content: "", contentHtml: null, attachments: [], signatureHash: null } as const;

// The same notes, with the text of those the viewer may not read removed. `contentHidden`
// tells the screens to show a placeholder.
export function redactConfidentialNotes<T extends NoteLike>(notes: T[], viewer: NoteViewer): (T & { contentHidden: boolean })[] {
  return notes.map((note) => (canReadNote(note, viewer) ? { ...note, contentHidden: false } : { ...note, ...HIDDEN, contentHidden: true }));
}

// Confidential notes whose text is disclosed to someone other than their author: these
// readings are written to the audit log.
export function confidentialNotesReadByOthers(notes: NoteLike[], viewer: NoteViewer): string[] {
  return notes.filter((note) => note.isConfidential && note.authorId !== viewer.userId && viewer.canReadConfidential).map((note) => note.id);
}
