import { test } from "node:test";
import assert from "node:assert/strict";
import { isSamePhoto, MAX_PHOTO_BYTES, parsePhotoUpload, photoETag } from "./photos";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

test("a photo is a JPEG or a PNG, recognised from its content", () => {
  assert.deepEqual(parsePhotoUpload(JPEG), { ok: true, mimeType: "image/jpeg" });
  assert.deepEqual(parsePhotoUpload(PNG), { ok: true, mimeType: "image/png" });
});

test("a PDF, a web page or an SVG is not a photo", () => {
  assert.deepEqual(parsePhotoUpload(PDF), { ok: false, error: "unsupported_type" });
  assert.deepEqual(parsePhotoUpload(new TextEncoder().encode("<html><script>")), { ok: false, error: "unsupported_type" });
  assert.deepEqual(parsePhotoUpload(new TextEncoder().encode("<svg onload=alert(1)>")), { ok: false, error: "unsupported_type" });
});

test("empty and oversized files are refused", () => {
  assert.deepEqual(parsePhotoUpload(new Uint8Array()), { ok: false, error: "file_required" });
  const large = new Uint8Array(MAX_PHOTO_BYTES + 1);
  large.set(JPEG);
  assert.deepEqual(parsePhotoUpload(large), { ok: false, error: "file_too_large" });
  const limit = new Uint8Array(MAX_PHOTO_BYTES);
  limit.set(JPEG);
  assert.equal(parsePhotoUpload(limit).ok, true);
});

test("a browser holding the same photo is recognised by its fingerprint", () => {
  assert.equal(isSamePhoto(photoETag("abc"), "abc"), true);
  assert.equal(isSamePhoto(`W/"abc"`, "abc"), true);
  assert.equal(isSamePhoto(`"old", "abc"`, "abc"), true);
  assert.equal(isSamePhoto(`"old"`, "abc"), false);
  assert.equal(isSamePhoto(null, "abc"), false);
});
