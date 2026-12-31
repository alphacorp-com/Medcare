// Staff file (docs/adr/0021): what the server accepts, who may see or change what, and which
// dates are coming up. Pure, unit-tested in staff-file.test.ts.

import { detectDocumentType, MAX_DOCUMENT_BYTES, safeFileName, type DocumentMimeType } from "@/lib/records/documents";

export type FileInput<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): FileInput<T> => ({ ok: true, value });
const fail = <T>(error: string): FileInput<T> => ({ ok: false, error });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^\+?[0-9 ().-]{6,30}$/;
const DAY_MS = 86_400_000;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const CONTRACT_KINDS = ["permanent", "fixed_term", "civil_servant", "state_contract", "temporary", "internship", "volunteer"] as const;
export type ContractKind = (typeof CONTRACT_KINDS)[number];
export const CREDENTIAL_KINDS = ["diploma", "order_registration", "practice_licence", "training"] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];
export const STAFF_DOCUMENT_CATEGORIES = ["contract", "diploma", "order_registration", "identity", "medical_fitness", "other"] as const;
export type StaffDocumentCategory = (typeof STAFF_DOCUMENT_CATEGORIES)[number];

// A calendar day, kept at midnight UTC. Refuses dates that do not exist (30 February).
function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCFullYear() < 1940 || date.getUTCFullYear() > 2100 ? null : date;
}
// Absent, null or blank → null.
function optionalDay(value: unknown): Date | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  return parseDay(value) ?? "invalid";
}
function optionalText(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const text = value.trim();
  if (text.length > max) return "invalid";
  return text === "" ? null : text;
}
function optionalPhone(value: unknown): string | null | "invalid" {
  const text = optionalText(value, 30);
  if (text === null || text === "invalid") return text;
  return PHONE.test(text) ? text : "invalid";
}

// ── Contact details ─────────────────────────────────────────────────────────

export interface ContactInput {
  phone: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;
  matricule: string | null;
}

// The whole block is sent each time. `matricule` is given by the employer: only those who
// manage the files may set it; from anyone else it is left as it is (`undefined`).
export function parseContact(body: unknown, { canSetMatricule }: { canSetMatricule: boolean }): FileInput<Omit<ContactInput, "matricule"> & { matricule?: string | null }> {
  if (!isRecord(body)) return fail("invalid_body");
  const phone = optionalPhone(body.phone);
  const emergencyContactPhone = optionalPhone(body.emergencyContactPhone);
  if (phone === "invalid" || emergencyContactPhone === "invalid") return fail("invalid_phone");
  const emergencyContactName = optionalText(body.emergencyContactName, 150);
  const emergencyContactRelation = optionalText(body.emergencyContactRelation, 60);
  if (emergencyContactName === "invalid" || emergencyContactRelation === "invalid") return fail("invalid_contact");
  const value = { phone, emergencyContactName, emergencyContactPhone, emergencyContactRelation };
  if (!canSetMatricule) return ok(value);
  const matricule = optionalText(body.matricule, 40);
  if (matricule === "invalid") return fail("invalid_matricule");
  return ok({ ...value, matricule });
}

// ── Contracts ───────────────────────────────────────────────────────────────

export interface ContractInput {
  kind: ContractKind;
  position: string;
  startDate: Date;
  endDate: Date | null;
  reference: string | null;
  notes: string | null;
}

export function parseContract(body: unknown): FileInput<ContractInput> {
  if (!isRecord(body)) return fail("invalid_body");
  if (!(CONTRACT_KINDS as readonly unknown[]).includes(body.kind)) return fail("invalid_kind");
  if (typeof body.position !== "string" || body.position.trim().length < 2 || body.position.trim().length > 120) return fail("invalid_position");
  const startDate = parseDay(body.startDate);
  const endDate = optionalDay(body.endDate);
  if (!startDate || endDate === "invalid" || (endDate && endDate < startDate)) return fail("invalid_dates");
  const reference = optionalText(body.reference, 80);
  const notes = optionalText(body.notes, 500);
  if (reference === "invalid") return fail("invalid_reference");
  if (notes === "invalid") return fail("invalid_notes");
  return ok({ kind: body.kind as ContractKind, position: body.position.trim(), startDate, endDate, reference, notes });
}

// ── Credentials ─────────────────────────────────────────────────────────────

export interface CredentialInput {
  kind: CredentialKind;
  title: string;
  issuer: string | null;
  reference: string | null;
  issuedOn: Date | null;
  expiresOn: Date | null;
}

export function parseCredential(body: unknown): FileInput<CredentialInput> {
  if (!isRecord(body)) return fail("invalid_body");
  if (!(CREDENTIAL_KINDS as readonly unknown[]).includes(body.kind)) return fail("invalid_kind");
  if (typeof body.title !== "string" || body.title.trim().length < 2 || body.title.trim().length > 150) return fail("invalid_title");
  const issuer = optionalText(body.issuer, 150);
  const reference = optionalText(body.reference, 80);
  if (issuer === "invalid") return fail("invalid_issuer");
  if (reference === "invalid") return fail("invalid_reference");
  const issuedOn = optionalDay(body.issuedOn);
  const expiresOn = optionalDay(body.expiresOn);
  if (issuedOn === "invalid" || expiresOn === "invalid" || (issuedOn && expiresOn && expiresOn < issuedOn)) return fail("invalid_dates");
  return ok({ kind: body.kind as CredentialKind, title: body.title.trim(), issuer, reference, issuedOn, expiresOn });
}

// ── Documents ───────────────────────────────────────────────────────────────

export interface StaffDocumentInput {
  title: string;
  category: StaffDocumentCategory;
  fileName: string;
  mimeType: DocumentMimeType;
}

// Same file rules as a patient document (docs/adr/0011): PDF, JPEG or PNG recognised from the
// content, 4 MB at most.
export function parseStaffDocumentUpload(fields: { title: unknown; category: unknown; fileName: unknown }, bytes: Uint8Array): FileInput<StaffDocumentInput> {
  if (bytes.length === 0) return fail("file_required");
  if (bytes.length > MAX_DOCUMENT_BYTES) return fail("file_too_large");
  const mimeType = detectDocumentType(bytes);
  if (!mimeType) return fail("unsupported_type");
  if (typeof fields.title !== "string" || fields.title.trim().length < 2 || fields.title.trim().length > 150) return fail("invalid_title");
  if (!(STAFF_DOCUMENT_CATEGORIES as readonly unknown[]).includes(fields.category)) return fail("invalid_category");
  return ok({ title: fields.title.trim(), category: fields.category as StaffDocumentCategory, fileName: safeFileName(typeof fields.fileName === "string" ? fields.fileName : "", mimeType), mimeType });
}

// ── Who may do what ─────────────────────────────────────────────────────────

export interface FileViewer {
  // The viewer's own line of the staff register, if their account is linked to one.
  staffMemberId: string | null;
  canRead: boolean;
  canUpdate: boolean;
  canVerify: boolean;
}

export const isOwnFile = (viewer: FileViewer, staffMemberId: string): boolean => viewer.staffMemberId !== null && viewer.staffMemberId === staffMemberId;
// One's own file, or every file with the read right.
export const canViewFile = (viewer: FileViewer, staffMemberId: string): boolean => viewer.canRead || isOwnFile(viewer, staffMemberId);
// Phone and person to notify: the person themself, or those who manage the files.
export const canEditContact = (viewer: FileViewer, staffMemberId: string): boolean => viewer.canUpdate || isOwnFile(viewer, staffMemberId);
// Contracts, credentials and documents: those who manage the files only.
export const canManageFile = (viewer: FileViewer): boolean => viewer.canUpdate;
// Nobody certifies their own diploma.
export function verifyRefusal(viewer: FileViewer, staffMemberId: string): "forbidden" | "own_file" | null {
  if (!viewer.canVerify) return "forbidden";
  return isOwnFile(viewer, staffMemberId) ? "own_file" : null;
}

// ── Dates coming up ─────────────────────────────────────────────────────────

export const DEADLINE_WARNING_DAYS = 60;
export type DeadlineStatus = "expired" | "soon";

// `date` is the last valid day. Null when there is no date or it is further than the warning.
export function deadlineStatus(date: Date | null, today: Date, warningDays = DEADLINE_WARNING_DAYS): DeadlineStatus | null {
  if (!date) return null;
  const days = Math.round((date.getTime() - today.getTime()) / DAY_MS);
  if (days < 0) return "expired";
  return days <= warningDays ? "soon" : null;
}

export interface Deadline {
  source: "contract" | "credential";
  id: string;
  kind: string;
  label: string;
  date: Date;
  status: DeadlineStatus;
}

// What needs attention in one file: the end of the contract in force (a contract that ended
// and was followed by another is history, not an alert), and every credential that expires.
export function fileDeadlines(
  contracts: readonly { id: string; kind: string; position: string; startDate: Date; endDate: Date | null }[],
  credentials: readonly { id: string; kind: string; title: string; expiresOn: Date | null }[],
  today: Date,
): Deadline[] {
  const deadlines: Deadline[] = [];
  const latest = [...contracts].sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0];
  if (latest?.endDate) {
    const status = deadlineStatus(latest.endDate, today);
    if (status) deadlines.push({ source: "contract", id: latest.id, kind: latest.kind, label: latest.position, date: latest.endDate, status });
  }
  for (const credential of credentials) {
    const status = deadlineStatus(credential.expiresOn, today);
    if (status && credential.expiresOn) deadlines.push({ source: "credential", id: credential.id, kind: credential.kind, label: credential.title, date: credential.expiresOn, status });
  }
  return deadlines.sort((a, b) => a.date.getTime() - b.date.getTime());
}
