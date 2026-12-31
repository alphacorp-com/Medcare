// Identity photos (docs/adr/0023): what the server accepts. Pure, unit-tested in
// photos.test.ts.

import { detectDocumentType } from "@/lib/records/documents";

// The browser shrinks a photo before sending it (see components/shared/identity-photo.tsx),
// so a file above this was not sent by the application's own screen.
export const MAX_PHOTO_BYTES = 512 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png"] as const;
export type PhotoMimeType = (typeof PHOTO_TYPES)[number];

export type PhotoResult = { ok: true; mimeType: PhotoMimeType } | { ok: false; error: "file_required" | "file_too_large" | "unsupported_type" };

// The type is read from the file's first bytes, never from its name nor from what the browser
// announces. A PDF, accepted as a document, is not a photo.
export function parsePhotoUpload(bytes: Uint8Array): PhotoResult {
  if (bytes.length === 0) return { ok: false, error: "file_required" };
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "file_too_large" };
  const mimeType = detectDocumentType(bytes);
  if (mimeType !== "image/jpeg" && mimeType !== "image/png") return { ok: false, error: "unsupported_type" };
  return { ok: true, mimeType };
}

// The photo's fingerprint as an HTTP validator: a browser that already holds this very photo
// is answered "not modified" instead of being sent the file again.
export const photoETag = (sha256: string): string => `"${sha256}"`;
export function isSamePhoto(ifNoneMatch: string | null, sha256: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(",").some((tag) => tag.trim().replace(/^W\//, "") === photoETag(sha256));
}
