import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canEditContact, canManageFile, canViewFile, deadlineStatus, fileDeadlines, parseContact, parseContract, parseCredential,
  parseStaffDocumentUpload, verifyRefusal, type FileViewer,
} from "./staff-file";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const TODAY = day("2027-01-15");
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const nobody: FileViewer = { staffMemberId: "me", canRead: false, canUpdate: false, canVerify: false };
const manager: FileViewer = { staffMemberId: "hr", canRead: true, canUpdate: true, canVerify: true };

test("contact: blank fields become null, phones are checked", () => {
  const parsed = parseContact({ phone: " +237 6 99 00 11 22 ", emergencyContactName: "", emergencyContactPhone: null }, { canSetMatricule: false });
  assert.deepEqual(parsed, { ok: true, value: { phone: "+237 6 99 00 11 22", emergencyContactName: null, emergencyContactPhone: null, emergencyContactRelation: null } });
  assert.deepEqual(parseContact({ phone: "call me" }, { canSetMatricule: false }), { ok: false, error: "invalid_phone" });
  assert.deepEqual(parseContact({ emergencyContactName: "x".repeat(151) }, { canSetMatricule: false }), { ok: false, error: "invalid_contact" });
  assert.deepEqual(parseContact([], { canSetMatricule: false }), { ok: false, error: "invalid_body" });
});

test("contact: the matricule is ignored from someone who may not set it", () => {
  const own = parseContact({ matricule: "A-1" }, { canSetMatricule: false });
  assert.ok(own.ok && !("matricule" in own.value));
  const managed = parseContact({ matricule: " A-1 " }, { canSetMatricule: true });
  assert.ok(managed.ok && managed.value.matricule === "A-1");
  assert.deepEqual(parseContact({ matricule: "x".repeat(41) }, { canSetMatricule: true }), { ok: false, error: "invalid_matricule" });
});

test("contract: kind, position and dates", () => {
  const parsed = parseContract({ kind: "fixed_term", position: " Infirmier ", startDate: "2026-02-01", endDate: "2027-01-31", notes: "" });
  assert.ok(parsed.ok);
  assert.equal(parsed.value.position, "Infirmier");
  assert.equal(parsed.value.endDate?.toISOString().slice(0, 10), "2027-01-31");
  assert.equal(parsed.value.notes, null);
  assert.equal(parseContract({ kind: "permanent", position: "Médecin", startDate: "2020-01-01" }).ok, true);
  assert.deepEqual(parseContract({ kind: "boss", position: "X Y", startDate: "2020-01-01" }), { ok: false, error: "invalid_kind" });
  assert.deepEqual(parseContract({ kind: "permanent", position: "X", startDate: "2020-01-01" }), { ok: false, error: "invalid_position" });
  assert.deepEqual(parseContract({ kind: "permanent", position: "Médecin", startDate: "2020-02-30" }), { ok: false, error: "invalid_dates" });
  assert.deepEqual(parseContract({ kind: "permanent", position: "Médecin", startDate: "2020-02-01", endDate: "2020-01-01" }), { ok: false, error: "invalid_dates" });
  assert.deepEqual(parseContract({ kind: "permanent", position: "Médecin", startDate: "2020-02-01", endDate: "soon" }), { ok: false, error: "invalid_dates" });
});

test("credential: title required, expiry not before issue", () => {
  const parsed = parseCredential({ kind: "order_registration", title: "Ordre des médecins", reference: "1234", issuedOn: "2026-01-01", expiresOn: "2026-12-31" });
  assert.ok(parsed.ok && parsed.value.reference === "1234" && parsed.value.issuer === null);
  assert.equal(parseCredential({ kind: "diploma", title: "Doctorat en médecine" }).ok, true);
  assert.deepEqual(parseCredential({ kind: "diploma", title: "" }), { ok: false, error: "invalid_title" });
  assert.deepEqual(parseCredential({ kind: "badge", title: "Doctorat" }), { ok: false, error: "invalid_kind" });
  assert.deepEqual(parseCredential({ kind: "diploma", title: "Doctorat", issuedOn: "2026-01-02", expiresOn: "2026-01-01" }), { ok: false, error: "invalid_dates" });
  assert.deepEqual(parseCredential({ kind: "diploma", title: "Doctorat", issuer: 4 }), { ok: false, error: "invalid_issuer" });
});

test("document: type read from the content, category from the staff list", () => {
  const parsed = parseStaffDocumentUpload({ title: "Contrat signé", category: "contract", fileName: "../../contrat.exe" }, PDF);
  assert.deepEqual(parsed, { ok: true, value: { title: "Contrat signé", category: "contract", fileName: "contrat.pdf", mimeType: "application/pdf" } });
  assert.deepEqual(parseStaffDocumentUpload({ title: "Page", category: "other", fileName: "a.pdf" }, new TextEncoder().encode("<html>")), { ok: false, error: "unsupported_type" });
  assert.deepEqual(parseStaffDocumentUpload({ title: "Contrat", category: "consent", fileName: "a.pdf" }, PDF), { ok: false, error: "invalid_category" });
  assert.deepEqual(parseStaffDocumentUpload({ title: "Contrat", category: "other", fileName: "a.pdf" }, new Uint8Array()), { ok: false, error: "file_required" });
  assert.deepEqual(parseStaffDocumentUpload({ title: "C", category: "other", fileName: "a.pdf" }, PDF), { ok: false, error: "invalid_title" });
});

test("rights: one's own file is readable, its contact editable, nothing else", () => {
  assert.equal(canViewFile(nobody, "me"), true);
  assert.equal(canViewFile(nobody, "other"), false);
  assert.equal(canEditContact(nobody, "me"), true);
  assert.equal(canEditContact(nobody, "other"), false);
  assert.equal(canManageFile(nobody), false);
  assert.equal(canViewFile({ ...nobody, staffMemberId: null }, "me"), false);
  assert.equal(canViewFile(manager, "other"), true);
  assert.equal(canEditContact(manager, "other"), true);
  assert.equal(canManageFile(manager), true);
});

test("rights: verifying needs the right and is never done on one's own file", () => {
  assert.equal(verifyRefusal(nobody, "other"), "forbidden");
  assert.equal(verifyRefusal({ ...manager, canVerify: false }, "other"), "forbidden");
  assert.equal(verifyRefusal(manager, "hr"), "own_file");
  assert.equal(verifyRefusal(manager, "other"), null);
});

test("deadline: expired, within the warning, or nothing", () => {
  assert.equal(deadlineStatus(null, TODAY), null);
  assert.equal(deadlineStatus(day("2027-01-14"), TODAY), "expired");
  assert.equal(deadlineStatus(day("2027-01-15"), TODAY), "soon");
  assert.equal(deadlineStatus(day("2027-03-16"), TODAY), "soon");
  assert.equal(deadlineStatus(day("2027-03-17"), TODAY), null);
});

test("deadlines of a file: only the latest contract counts, soonest first", () => {
  const contracts = [
    { id: "old", kind: "fixed_term", position: "Stagiaire", startDate: day("2024-01-01"), endDate: day("2024-12-31") },
    { id: "now", kind: "fixed_term", position: "Infirmier", startDate: day("2025-01-01"), endDate: day("2027-02-28") },
  ];
  const credentials = [
    { id: "order", kind: "order_registration", title: "Ordre", expiresOn: day("2026-12-31") },
    { id: "diploma", kind: "diploma", title: "Diplôme d'État", expiresOn: null },
    { id: "far", kind: "training", title: "Gestes d'urgence", expiresOn: day("2029-01-01") },
  ];
  assert.deepEqual(fileDeadlines(contracts, credentials, TODAY).map((d) => [d.id, d.status]), [["order", "expired"], ["now", "soon"]]);
  // A renewed contract without an end date silences the alert of the one before.
  assert.deepEqual(fileDeadlines([...contracts, { id: "cdi", kind: "permanent", position: "Infirmier", startDate: day("2027-01-01"), endDate: null }], [], TODAY), []);
});
