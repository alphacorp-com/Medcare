import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { isSamePhoto, MAX_PHOTO_BYTES, parsePhotoUpload, photoETag } from "@/lib/photos";

// Identity photos (docs/adr/0023): reading, replacing and removing one. Shared by the patient
// and the staff routes, which decide who may call these: nothing here checks a right.

export interface PhotoTarget {
  tenantId: string;
  subjectType: "patient" | "staff";
  // Patient.id or StaffMember.id, already checked by the route to belong to tenantId.
  subjectId: string;
}

const refuse = (code: string, status: number) => NextResponse.json({ error: code, code, success: false }, { status });
const subjectOf = ({ subjectType, subjectId }: PhotoTarget) => (subjectType === "patient" ? { patientId: subjectId } : { staffMemberId: subjectId });
// The person's photo, in their facility only.
const keyOf = (target: PhotoTarget) => ({ ...subjectOf(target), tenantId: target.tenantId });

// The fingerprint of the person's photo, or null without one: sent with the patient file and the
// staff file so that the screen knows whether to ask for the photo, and asks again when it changes.
export async function photoVersionOf(target: PhotoTarget): Promise<string | null> {
  const photo = await prisma.identityPhoto.findUnique({ where: keyOf(target), select: { sha256: true } });
  return photo?.sha256 ?? null;
}

// The photo itself, or 404 when the person has none. Revalidated on every display: a browser
// that already holds this photo is answered 304 without the file.
export async function servePhoto(request: Request, target: PhotoTarget): Promise<NextResponse> {
  const meta = await prisma.identityPhoto.findUnique({ where: keyOf(target), select: { mimeType: true, sha256: true } });
  if (!meta) return refuse("no_photo", 404);
  const headers = {
    ETag: photoETag(meta.sha256),
    // Kept by the browser of the signed-in user only, and checked again before each use.
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  if (isSamePhoto(request.headers.get("if-none-match"), meta.sha256)) return new NextResponse(null, { status: 304, headers });
  const stored = await prisma.identityPhoto.findUnique({ where: keyOf(target), select: { content: true } });
  if (!stored) return refuse("no_photo", 404);
  return new NextResponse(Buffer.from(stored.content), {
    // The type detected at upload (JPEG or PNG), never one announced by the uploader. The
    // strict Content-Security-Policy of these routes is set in next.config.ts.
    headers: { ...headers, "Content-Type": meta.mimeType, "Content-Length": String(stored.content.length) },
  });
}

type Saved = { ok: true; replaced: boolean; mimeType: string; sizeBytes: number } | { ok: false; response: NextResponse };

// Multipart form with one `file`. The person's previous photo, if any, is replaced.
export async function savePhoto(request: Request, target: PhotoTarget, uploadedById: string): Promise<Saved> {
  // Refused before the body is read when the announced size is already too large.
  const announced = Number(request.headers.get("content-length") ?? 0);
  if (announced > MAX_PHOTO_BYTES + 16 * 1024) return { ok: false, response: refuse("file_too_large", 413) };
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return { ok: false, response: refuse("file_required", 400) };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, response: refuse("file_too_large", 413) };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parsePhotoUpload(bytes);
  if (!parsed.ok) return { ok: false, response: refuse(parsed.error, parsed.error === "file_too_large" ? 413 : 400) };

  const data = { mimeType: parsed.mimeType, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), content: bytes, uploadedById };
  const existing = await prisma.identityPhoto.findUnique({ where: keyOf(target), select: { id: true } });
  await prisma.identityPhoto.upsert({ where: keyOf(target), create: { ...keyOf(target), ...data }, update: data });
  return { ok: true, replaced: existing !== null, mimeType: parsed.mimeType, sizeBytes: bytes.length };
}

// True when a photo was removed.
export async function removePhoto(target: PhotoTarget): Promise<boolean> {
  const removed = await prisma.identityPhoto.deleteMany({ where: keyOf(target) });
  return removed.count > 0;
}
