import { test } from "node:test";
import assert from "node:assert/strict";
import { canOpenDocument, detectDocumentType, MAX_DOCUMENT_BYTES, parseDocumentRemoval, parseDocumentUpload, safeFileName } from "./documents";

const bytes = (head: number[], length = 64) => Uint8Array.from({ length }, (_, i) => head[i] ?? 0);
const PDF = bytes([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0]);
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const text = (value: string) => new TextEncoder().encode(value);
const fields = (over: Record<string, unknown> = {}) => ({ title: "Echographie", category: "imaging", isConfidential: "false", fileName: "scan.pdf", ...over });

test("the type comes from the file's content, not from its name", () => {
  assert.deepEqual([detectDocumentType(PDF), detectDocumentType(JPEG), detectDocumentType(PNG)], ["application/pdf", "image/jpeg", "image/png"]);
  for (const content of ["<html><script>alert(1)</script></html>", "<svg xmlns='http://www.w3.org/2000/svg'/>", "PK\u0003\u0004", "MZ", "GIF89a", ""]) {
    assert.equal(detectDocumentType(text(content)), null, content);
  }
  // An HTML page named like a PDF is refused; a PDF named like an image is stored as a PDF.
  assert.deepEqual(parseDocumentUpload(fields({ fileName: "resultat.pdf" }), text("<html></html>")), { ok: false, error: "unsupported_type" });
  const renamed = parseDocumentUpload(fields({ fileName: "photo.png" }), PDF);
  assert.ok(renamed.ok);
  assert.deepEqual([renamed.value.mimeType, renamed.value.fileName], ["application/pdf", "photo.pdf"]);
});

test("size, title and category are checked", () => {
  assert.deepEqual(parseDocumentUpload(fields(), new Uint8Array(0)), { ok: false, error: "file_required" });
  assert.deepEqual(parseDocumentUpload(fields(), bytes([0x25, 0x50, 0x44, 0x46, 0x2d], MAX_DOCUMENT_BYTES + 1)), { ok: false, error: "file_too_large" });
  assert.equal(parseDocumentUpload(fields(), bytes([0x25, 0x50, 0x44, 0x46, 0x2d], MAX_DOCUMENT_BYTES)).ok, true);
  for (const title of ["", " a ", "x".repeat(151), 3, undefined]) assert.deepEqual(parseDocumentUpload(fields({ title }), PDF), { ok: false, error: "invalid_title" }, String(title));
  for (const category of ["", "invoice", undefined]) assert.deepEqual(parseDocumentUpload(fields({ category }), PDF), { ok: false, error: "invalid_category" });
});

test("confidential only when asked; the title is trimmed", () => {
  const plain = parseDocumentUpload(fields({ title: "  Courrier  ", isConfidential: undefined }), PNG);
  const secret = parseDocumentUpload(fields({ isConfidential: "true" }), JPEG);
  assert.ok(plain.ok && secret.ok);
  assert.deepEqual([plain.value.title, plain.value.isConfidential, secret.value.isConfidential], ["Courrier", false, true]);
});

test("the stored file name cannot carry a path, a quote or a line break", () => {
  for (const name of ["../../etc/passwd", 'a"b\r\nSet-Cookie: x=1.pdf', "C:\\Users\\x\\scan.pdf", "résultat écho.PDF"]) {
    assert.match(safeFileName(name, "application/pdf"), /^[\w .-]+\.pdf$/, name);
    assert.doesNotMatch(safeFileName(name, "application/pdf"), /[\/\\"\r\n:]/, name);
  }
  assert.equal(safeFileName("", "image/png"), "document.png");
  assert.equal(safeFileName("../../etc/passwd", "application/pdf"), "passwd.pdf");
  assert.equal(safeFileName("C:\\Users\\x\\scan.PDF", "application/pdf"), "scan.pdf");
  assert.equal(safeFileName("...", "image/jpeg"), "document.jpg");
  assert.equal(safeFileName("résultat écho.PDF", "application/pdf"), "resultat echo.pdf");
});

test("a withdrawal needs a reason", () => {
  assert.deepEqual(parseDocumentRemoval({ reason: " " }), { ok: false, error: "reason_required" });
  assert.deepEqual(parseDocumentRemoval(null), { ok: false, error: "invalid_body" });
  assert.deepEqual(parseDocumentRemoval({ reason: " Mauvais patient " }), { ok: true, value: { reason: "Mauvais patient" } });
});

test("a confidential document opens for its author and granted roles only", () => {
  const doc = { uploadedById: "psy", isConfidential: true };
  assert.equal(canOpenDocument(doc, { userId: "psy", canReadConfidential: false }), true);
  assert.equal(canOpenDocument(doc, { userId: "chef", canReadConfidential: true }), true);
  assert.equal(canOpenDocument(doc, { userId: "nurse", canReadConfidential: false }), false);
  assert.equal(canOpenDocument({ ...doc, isConfidential: false }, { userId: "nurse", canReadConfidential: false }), true);
});
