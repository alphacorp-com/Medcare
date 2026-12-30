import { parseEventDate } from "@/lib/maternity/input";
import { BLOOD_PRODUCTS, DEROGATIONS, isBagExpired, needsCrossmatch, type BloodProduct, type Derogation } from "./compatibility";

// Server-side validation of the blood bank (RMA3 V.6): donors, mobile collections,
// donations (bags) and what becomes of a bag. Pure, unit-tested in input.test.ts.

export type BloodInput<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): BloodInput<T> => ({ ok: true, value });
const fail = <T>(error: string): BloodInput<T> => ({ ok: false, error });

type Body = Record<string, unknown>;
const isBody = (b: unknown): b is Body => typeof b === "object" && b !== null && !Array.isArray(b);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9._/-]{1,40}$/;
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const DONOR_TYPES = ["voluntary", "family"] as const;
export const TEST_RESULTS = ["not_done", "negative", "positive", "indeterminate"] as const;
type TestResult = (typeof TEST_RESULTS)[number];

export const CROSSMATCH_RESULTS = ["compatible", "incompatible"] as const;

// Longest shelf life accepted for a bag (frozen plasma), to catch a mistyped year.
const MAX_SHELF_LIFE_DAYS = 3 * 366;

// The expiry day printed on the bag (YYYY-MM-DD), on or after the collection day.
function parseExpiry(value: unknown, collectedAt: Date): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  const days = (date.getTime() - Date.parse(`${collectedAt.toISOString().slice(0, 10)}T00:00:00.000Z`)) / 86_400_000;
  return days >= 0 && days <= MAX_SHELF_LIFE_DAYS ? date : null;
}

const blank = (value: unknown) => value === undefined || value === null || value === "";

export interface DonorInput {
  code: string;
  fullName: string;
  sex: "M" | "F";
  birthDate: Date | null;
  phone: string | null;
  bloodGroup: (typeof BLOOD_GROUPS)[number] | null;
  donorType: (typeof DONOR_TYPES)[number];
  patientId: string | null;
}

export function parseDonor(body: unknown, now = new Date()): BloodInput<DonorInput> {
  if (!isBody(body)) return fail("invalid_body");
  if (typeof body.code !== "string" || !CODE.test(body.code.trim())) return fail("invalid_code");
  if (typeof body.fullName !== "string" || !body.fullName.trim() || body.fullName.trim().length > 150) return fail("invalid_name");
  if (body.sex !== "M" && body.sex !== "F") return fail("invalid_sex");
  let birthDate: Date | null = null;
  if (body.birthDate !== undefined && body.birthDate !== null && body.birthDate !== "") {
    const d = parseEventDate(body.birthDate, now, null);
    if (d === "invalid" || d === null) return fail("invalid_birth_date");
    birthDate = d;
  }
  let phone: string | null = null;
  if (body.phone !== undefined && body.phone !== null && body.phone !== "") {
    if (typeof body.phone !== "string" || !/^\+?[0-9 ().-]{6,30}$/.test(body.phone.trim())) return fail("invalid_phone");
    phone = body.phone.trim();
  }
  const bloodGroup = body.bloodGroup === undefined || body.bloodGroup === null || body.bloodGroup === "" ? null : body.bloodGroup;
  if (bloodGroup !== null && !oneOf(BLOOD_GROUPS, bloodGroup)) return fail("invalid_blood_group");
  if (!oneOf(DONOR_TYPES, body.donorType)) return fail("invalid_donor_type");
  const patientId = body.patientId === undefined || body.patientId === null || body.patientId === "" ? null : body.patientId;
  if (patientId !== null && (typeof patientId !== "string" || !UUID.test(patientId))) return fail("invalid_patient");
  return ok({ code: body.code.trim().toUpperCase(), fullName: body.fullName.trim(), sex: body.sex, birthDate, phone, bloodGroup, donorType: body.donorType, patientId });
}

export interface SessionInput {
  heldAt: Date;
  location: string;
}

export function parseCollectionSession(body: unknown, now = new Date()): BloodInput<SessionInput> {
  if (!isBody(body)) return fail("invalid_body");
  const heldAt = parseEventDate(body.heldAt, now);
  if (heldAt === "invalid" || heldAt === null) return fail("invalid_date");
  if (typeof body.location !== "string" || !body.location.trim() || body.location.trim().length > 150) return fail("invalid_location");
  return ok({ heldAt, location: body.location.trim() });
}

export interface DonationInput {
  donorId: string;
  sessionId: string | null;
  bagNumber: string;
  collectedAt: Date;
  product: BloodProduct;
  bloodGroup: (typeof BLOOD_GROUPS)[number] | null;
  expiresAt: Date;
  hivResult: TestResult;
  hbvResult: TestResult;
  hcvResult: TestResult;
  syphilisResult: TestResult;
}

function testResults(body: Body): BloodInput<Pick<DonationInput, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult">> {
  const value = {} as Pick<DonationInput, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult">;
  for (const field of ["hivResult", "hbvResult", "hcvResult", "syphilisResult"] as const) {
    const result = body[field] ?? "not_done";
    if (!oneOf(TEST_RESULTS, result)) return fail(`invalid_${field}`);
    value[field] = result;
  }
  return ok(value);
}

export function parseDonation(body: unknown, now = new Date()): BloodInput<DonationInput> {
  if (!isBody(body)) return fail("invalid_body");
  if (typeof body.donorId !== "string" || !UUID.test(body.donorId)) return fail("invalid_donor");
  const sessionId = body.sessionId === undefined || body.sessionId === null || body.sessionId === "" ? null : body.sessionId;
  if (sessionId !== null && (typeof sessionId !== "string" || !UUID.test(sessionId))) return fail("invalid_session");
  if (typeof body.bagNumber !== "string" || !CODE.test(body.bagNumber.trim())) return fail("invalid_bag_number");
  const collectedAt = parseEventDate(body.collectedAt, now);
  if (collectedAt === "invalid" || collectedAt === null) return fail("invalid_date");
  const product = body.product ?? "whole_blood";
  if (!oneOf(BLOOD_PRODUCTS, product)) return fail("invalid_product");
  const bloodGroup = blank(body.bloodGroup) ? null : body.bloodGroup;
  if (bloodGroup !== null && !oneOf(BLOOD_GROUPS, bloodGroup)) return fail("invalid_blood_group");
  const expiresAt = parseExpiry(body.expiresAt, collectedAt);
  if (!expiresAt) return fail("invalid_expiry");
  const tests = testResults(body);
  if (!tests.ok) return tests;
  return ok({ donorId: body.donorId, sessionId, bagNumber: body.bagNumber.trim().toUpperCase(), collectedAt, product, bloodGroup, expiresAt, ...tests.value });
}

// What happens to a bag after collection: label (product, group, expiry), test results,
// available, crossmatch, served, transfused, destroyed. A bag with a positive or indeterminate
// test can only be destroyed; an expired bag can only be destroyed. Whether a bag suits a
// recipient is decided by checkTransfusion (compatibility.ts) once the recipient is loaded.
export type BagUpdate =
  | { action: "tests"; results: Pick<DonationInput, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult"> }
  | { action: "label"; label: { product?: BloodProduct; bloodGroup?: (typeof BLOOD_GROUPS)[number]; expiresAt?: Date } }
  | { action: "crossmatch"; recipientPatientId: string; result: (typeof CROSSMATCH_RESULTS)[number] }
  | { action: "release" }
  | { action: "serve"; at: Date }
  | { action: "transfuse"; at: Date; recipientPatientId: string; derogation: Derogation | null; derogationReason: string | null }
  | { action: "destroy"; at: Date; reason: string };

export interface BagState {
  status: string;
  collectedAt: Date;
  product: BloodProduct;
  bloodGroup: string | null;
  expiresAt: Date | null;
  hivResult: string;
  hbvResult: string;
  hcvResult: string;
  syphilisResult: string;
}

const RESULTS_OF = (s: Pick<BagState, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult">) => [s.hivResult, s.hbvResult, s.hcvResult, s.syphilisResult];
export const isFullyTested = (s: Pick<BagState, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult">) => RESULTS_OF(s).every((r) => r !== "not_done");
export const isReactive = (s: Pick<BagState, "hivResult" | "hbvResult" | "hcvResult" | "syphilisResult">) => RESULTS_OF(s).some((r) => r === "positive" || r === "indeterminate");

export function parseBagUpdate(body: unknown, bag: BagState, now = new Date()): BloodInput<BagUpdate> {
  if (!isBody(body)) return fail("invalid_body");
  const at = () => {
    const d = parseEventDate(body.at, now);
    return d === "invalid" || d === null || d < bag.collectedAt ? null : d;
  };
  switch (body.action) {
    case "tests": {
      if (bag.status !== "quarantine") return fail("bag_not_in_quarantine");
      const results = testResults(body);
      return results.ok ? ok({ action: "tests", results: results.value }) : results;
    }
    case "label": {
      if (bag.status !== "quarantine" && bag.status !== "available" && bag.status !== "served") return fail("bag_already_used");
      // Once out of quarantine, the label can be completed, never rewritten.
      const locked = bag.status !== "quarantine";
      const label: { product?: BloodProduct; bloodGroup?: (typeof BLOOD_GROUPS)[number]; expiresAt?: Date } = {};
      if (!blank(body.product) && body.product !== bag.product) {
        if (!oneOf(BLOOD_PRODUCTS, body.product)) return fail("invalid_product");
        if (locked) return fail("bag_label_locked");
        label.product = body.product;
      }
      if (!blank(body.bloodGroup) && body.bloodGroup !== bag.bloodGroup) {
        if (!oneOf(BLOOD_GROUPS, body.bloodGroup)) return fail("invalid_blood_group");
        if (locked && bag.bloodGroup !== null) return fail("bag_label_locked");
        label.bloodGroup = body.bloodGroup;
      }
      if (!blank(body.expiresAt)) {
        const expiresAt = parseExpiry(body.expiresAt, bag.collectedAt);
        if (!expiresAt) return fail("invalid_expiry");
        if (expiresAt.getTime() !== bag.expiresAt?.getTime()) {
          if (locked && bag.expiresAt !== null) return fail("bag_label_locked");
          label.expiresAt = expiresAt;
        }
      }
      return Object.keys(label).length > 0 ? ok({ action: "label", label }) : fail("nothing_to_change");
    }
    case "crossmatch": {
      if (bag.status !== "available" && bag.status !== "served") return fail("bag_not_available");
      if (!needsCrossmatch(bag.product)) return fail("crossmatch_not_applicable");
      if (isBagExpired(bag.expiresAt, now)) return fail("bag_expired");
      if (typeof body.recipientPatientId !== "string" || !UUID.test(body.recipientPatientId)) return fail("recipient_required");
      if (!oneOf(CROSSMATCH_RESULTS, body.result)) return fail("invalid_crossmatch_result");
      return ok({ action: "crossmatch", recipientPatientId: body.recipientPatientId, result: body.result });
    }
    case "release":
      if (bag.status !== "quarantine") return fail("bag_not_in_quarantine");
      // Only a bag tested negative for the four markers can be used.
      if (!isFullyTested(bag) || isReactive(bag)) return fail("bag_not_safe");
      if (!bag.bloodGroup) return fail("bag_group_missing");
      if (!bag.expiresAt) return fail("bag_expiry_missing");
      if (isBagExpired(bag.expiresAt, now)) return fail("bag_expired");
      return ok({ action: "release" });
    case "serve": {
      if (bag.status !== "available") return fail("bag_not_available");
      const d = at();
      if (!d) return fail("invalid_date");
      if (isBagExpired(bag.expiresAt, d)) return fail("bag_expired");
      return ok({ action: "serve", at: d });
    }
    case "transfuse": {
      if (bag.status !== "available" && bag.status !== "served") return fail("bag_not_available");
      const d = at();
      if (!d) return fail("invalid_date");
      if (!bag.expiresAt) return fail("bag_expiry_missing");
      if (isBagExpired(bag.expiresAt, d)) return fail("bag_expired");
      // The recipient is required: the compatibility is checked against their group.
      if (blank(body.recipientPatientId)) return fail("recipient_required");
      if (typeof body.recipientPatientId !== "string" || !UUID.test(body.recipientPatientId)) return fail("invalid_patient");
      const derogation = blank(body.derogation) ? null : body.derogation;
      if (derogation !== null && !oneOf(DEROGATIONS, derogation)) return fail("invalid_derogation");
      const reason = typeof body.derogationReason === "string" ? body.derogationReason.trim() : "";
      if (derogation !== null && (reason.length < 3 || reason.length > 200)) return fail("derogation_reason_required");
      return ok({ action: "transfuse", at: d, recipientPatientId: body.recipientPatientId, derogation, derogationReason: derogation ? reason : null });
    }
    case "destroy": {
      if (bag.status === "transfused" || bag.status === "destroyed") return fail("bag_already_used");
      const d = at();
      if (!d) return fail("invalid_date");
      if (typeof body.reason !== "string" || body.reason.trim().length < 3 || body.reason.trim().length > 200) return fail("invalid_reason");
      return ok({ action: "destroy", at: d, reason: body.reason.trim() });
    }
    default:
      return fail("invalid_action");
  }
}
