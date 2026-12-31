// Documents attached to a patient's file (docs/adr/0011): what the server accepts. Pure,
// unit-tested in documents.test.ts.

export type DocumentResult<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): DocumentResult<T> => ({ ok: true, value });
const fail = <T>(error: string): DocumentResult<T> => ({ ok: false, error });

export const DOCUMENT_CATEGORIES = ["external_result", "letter", "imaging", "consent", "other"] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

// Kept under the request-size limit of the smallest hosting the application runs on.
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const ACCEPTED_DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type DocumentMimeType = (typeof ACCEPTED_DOCUMENT_TYPES)[number];

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((byte, i) => bytes[i] === byte);

// The type is read from the file's first bytes: the name and the type announced by the browser
// are not trusted. Anything else (HTML, SVG, scripts, archives, office files) is refused.
export function detectDocumentType(bytes: Uint8Array): DocumentMimeType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  return null;
}

const EXTENSION: Record<DocumentMimeType, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

// A name safe to send back in a download header: letters, digits, space, dot, dash, underscore,
// never starting with a dot, with the extension of the detected type.
export function safeFileName(name: string, mimeType: DocumentMimeType): string {
  // Only the last segment: a browser may send a path.
  const base = (name.split(/[\\/]/).pop() ?? "").replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[^\w .-]/g, "").replace(/\s+/g, " ").replace(/^[. ]+/, "").trim().slice(0, 120);
  return `${base || "document"}.${EXTENSION[mimeType]}`;
}

export interface DocumentInput {
  title: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: DocumentMimeType;
  isConfidential: boolean;
}

// `fields` are the text fields of the upload form; `bytes` the file's content.
export function parseDocumentUpload(fields: { title: unknown; category: unknown; isConfidential: unknown; fileName: unknown }, bytes: Uint8Array): DocumentResult<DocumentInput> {
  if (bytes.length === 0) return fail("file_required");
  if (bytes.length > MAX_DOCUMENT_BYTES) return fail("file_too_large");
  const mimeType = detectDocumentType(bytes);
  if (!mimeType) return fail("unsupported_type");
  if (typeof fields.title !== "string" || fields.title.trim().length < 2 || fields.title.trim().length > 150) return fail("invalid_title");
  if (!(DOCUMENT_CATEGORIES as readonly unknown[]).includes(fields.category)) return fail("invalid_category");
  return ok({
    title: fields.title.trim(),
    category: fields.category as DocumentCategory,
    fileName: safeFileName(typeof fields.fileName === "string" ? fields.fileName : "", mimeType),
    mimeType,
    isConfidential: fields.isConfidential === "true" || fields.isConfidential === true,
  });
}

export function parseDocumentRemoval(body: unknown): DocumentResult<{ reason: string }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("invalid_body");
  const reason = (body as Record<string, unknown>).reason;
  if (typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 255) return fail("reason_required");
  return ok({ reason: reason.trim() });
}

// Same rule as a confidential note (docs/adr/0008): its author and the roles granted the right.
export interface DocumentViewer {
  userId: string;
  canReadConfidential: boolean;
}
export function canOpenDocument(document: { uploadedById: string; isConfidential: boolean }, viewer: DocumentViewer): boolean {
  return !document.isConfidential || document.uploadedById === viewer.userId || viewer.canReadConfidential;
}
