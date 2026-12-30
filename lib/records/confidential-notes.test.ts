import { test } from "node:test";
import assert from "node:assert/strict";
import { canReadNote, confidentialNotesReadByOthers, redactConfidentialNotes } from "./confidential-notes";

const note = (over: Partial<{ id: string; authorId: string; isConfidential: boolean }> = {}) => ({
  id: "n1", authorId: "psy", isConfidential: true, title: "Séance 3", content: "texte", contentHtml: "<p>texte</p>", attachments: [{ name: "a.pdf" }], signatureHash: "h", type: "observation", createdAt: "2026-12-30", ...over,
});
const author = { userId: "psy", canReadConfidential: false };
const granted = { userId: "chief", canReadConfidential: true };
const other = { userId: "nurse", canReadConfidential: false };

test("an ordinary note is read by everyone", () => {
  assert.equal(canReadNote(note({ isConfidential: false }), other), true);
  assert.equal(redactConfidentialNotes([note({ isConfidential: false })], other)[0].content, "texte");
});

test("a confidential note is read by its author and by a granted role only", () => {
  assert.equal(canReadNote(note(), author), true);
  assert.equal(canReadNote(note(), granted), true);
  assert.equal(canReadNote(note(), other), false);
});

test("the others keep the date, author and type, and lose every piece of text", () => {
  const [hidden] = redactConfidentialNotes([note()], other);
  assert.deepEqual(
    { title: hidden.title, content: hidden.content, contentHtml: hidden.contentHtml, attachments: hidden.attachments, signatureHash: hidden.signatureHash, contentHidden: hidden.contentHidden },
    { title: null, content: "", contentHtml: null, attachments: [], signatureHash: null, contentHidden: true }
  );
  assert.deepEqual({ authorId: hidden.authorId, type: hidden.type, createdAt: hidden.createdAt, isConfidential: hidden.isConfidential }, { authorId: "psy", type: "observation", createdAt: "2026-12-30", isConfidential: true });
  assert.equal(JSON.stringify(hidden).includes("texte"), false);
  assert.equal(JSON.stringify(hidden).includes("Séance"), false);
});

test("only the reading of someone else's confidential note is audited", () => {
  const notes = [note(), note({ id: "n2", authorId: "chief" }), note({ id: "n3", isConfidential: false })];
  assert.deepEqual(confidentialNotesReadByOthers(notes, granted), ["n1"]);
  assert.deepEqual(confidentialNotesReadByOthers(notes, author), []);
  assert.deepEqual(confidentialNotesReadByOthers(notes, other), []);
});
