// Ambulances and their trips (docs/adr/0013). Pure, unit-tested in ambulance.test.ts.
import { fail, isRecord, ok, optionalText, pastDateTime, type TransportResult } from "./referral";

export const AMBULANCE_STATUSES = ["in_service", "broken", "maintenance", "retired"] as const;
export type AmbulanceStatus = (typeof AMBULANCE_STATUSES)[number];
export const TRIP_PURPOSES = ["patient_referral", "home_evacuation", "other"] as const;
export type TripPurpose = (typeof TRIP_PURPOSES)[number];

const MAX_ODOMETER = 9_999_999;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AmbulanceInput {
  plate: string;
  label: string;
}

export function parseAmbulance(body: unknown): TransportResult<AmbulanceInput> {
  if (!isRecord(body)) return fail("invalid_body");
  const plate = optionalText(body.plate, 20);
  if (plate === "invalid" || plate === null || plate.length < 2) return fail("invalid_plate");
  const label = optionalText(body.label, 100);
  if (label === "invalid" || label === null || label.length < 2) return fail("invalid_label");
  // One spelling per vehicle: upper case, single spaces.
  return ok({ plate: plate.toUpperCase().replace(/\s+/g, " "), label });
}

export function parseStatusChange(body: unknown, current: AmbulanceStatus): TransportResult<{ status: AmbulanceStatus; note: string | null }> {
  if (!isRecord(body)) return fail("invalid_body");
  if (!(AMBULANCE_STATUSES as readonly unknown[]).includes(body.status)) return fail("invalid_status");
  if (body.status === current) return fail("same_status");
  const note = optionalText(body.note, 255);
  if (note === "invalid") return fail("invalid_note");
  // Taking a vehicle out of service must say why.
  if (body.status !== "in_service" && (note === null || note.length < 3)) return fail("note_required");
  return ok({ status: body.status as AmbulanceStatus, note });
}

function odometer(value: unknown): number | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_ODOMETER ? n : "invalid";
}

export interface TripInput {
  ambulanceId: string;
  referralId: string | null;
  purpose: TripPurpose;
  origin: string;
  destination: string;
  driverName: string;
  attendantName: string | null;
  departedAt: Date;
  odometerStart: number;
  notes: string | null;
}

// A departure. That the ambulance exists, is in service and is not already out, and that the
// referral belongs to the facility, is checked by the route against the database.
export function parseTripDeparture(body: unknown, now = new Date()): TransportResult<TripInput> {
  if (!isRecord(body)) return fail("invalid_body");
  if (typeof body.ambulanceId !== "string" || !UUID_RE.test(body.ambulanceId)) return fail("invalid_ambulance");
  if (!(TRIP_PURPOSES as readonly unknown[]).includes(body.purpose)) return fail("invalid_purpose");
  const purpose = body.purpose as TripPurpose;
  const referralId = body.referralId === undefined || body.referralId === null || body.referralId === "" ? null : body.referralId;
  if (referralId !== null && (typeof referralId !== "string" || !UUID_RE.test(referralId))) return fail("invalid_referral");
  // A referral is only attached to a trip made for one.
  if (referralId !== null && purpose !== "patient_referral") return fail("invalid_referral");
  const origin = optionalText(body.origin, 150);
  const destination = optionalText(body.destination, 150);
  const driverName = optionalText(body.driverName, 120);
  const attendantName = optionalText(body.attendantName, 120);
  const notes = optionalText(body.notes, 500);
  if (origin === "invalid" || origin === null || origin.length < 2) return fail("invalid_origin");
  if (destination === "invalid" || destination === null || destination.length < 2) return fail("invalid_destination");
  if (driverName === "invalid" || driverName === null || driverName.length < 2) return fail("driver_required");
  if (attendantName === "invalid") return fail("invalid_attendant");
  if (notes === "invalid") return fail("invalid_notes");
  const departedAt = pastDateTime(body.departedAt, now);
  if (departedAt === "invalid") return fail("invalid_date");
  if (departedAt === "future") return fail("future_date");
  const odometerStart = odometer(body.odometerStart);
  if (odometerStart === "invalid" || odometerStart === null) return fail("invalid_odometer");
  return ok({ ambulanceId: body.ambulanceId, referralId: referralId as string | null, purpose, origin, destination, driverName, attendantName, departedAt, odometerStart, notes });
}

export function parseTripReturn(body: unknown, trip: { departedAt: Date; odometerStart: number }, now = new Date()): TransportResult<{ returnedAt: Date; odometerEnd: number }> {
  if (!isRecord(body)) return fail("invalid_body");
  const returnedAt = pastDateTime(body.returnedAt, now);
  if (returnedAt === "invalid") return fail("invalid_date");
  if (returnedAt === "future") return fail("future_date");
  if (returnedAt.getTime() < trip.departedAt.getTime()) return fail("return_before_departure");
  const odometerEnd = odometer(body.odometerEnd);
  if (odometerEnd === "invalid" || odometerEnd === null) return fail("invalid_odometer");
  if (odometerEnd < trip.odometerStart) return fail("odometer_decreased");
  return ok({ returnedAt, odometerEnd });
}

export function parseTripCancel(body: unknown): TransportResult<{ reason: string }> {
  if (!isRecord(body)) return fail("invalid_body");
  const reason = optionalText(body.reason, 255);
  if (reason === "invalid" || reason === null || reason.length < 3) return fail("reason_required");
  return ok({ reason });
}

export interface StatusChange {
  ambulanceId: string;
  status: AmbulanceStatus;
  changedAt: Date;
}

const localDay = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

// Days of the month `period` ("YYYYMM") on which the facility had ambulances but none in
// service — the RMA3's "days the ambulance was not functional" (VI.4-004).
// A day is judged on the state at its end (facility time): the last status recorded for each
// vehicle on or before that day. Retired vehicles and days before the first vehicle was
// registered do not count; days after today are not counted yet. null: no ambulance was ever
// registered, so nothing can be proposed.
export function ambulanceDownDays(changes: readonly StatusChange[], period: string, now: Date, timeZone: string): number | null {
  if (changes.length === 0) return null;
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(4, 6));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = localDay(now, timeZone);
  const dated = changes.map((change) => ({ ...change, day: localDay(change.changedAt, timeZone) })).sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
  let down = 0;
  for (let d = 1; d <= daysInMonth; d += 1) {
    const day = `${period.slice(0, 4)}-${period.slice(4, 6)}-${String(d).padStart(2, "0")}`;
    if (day > today) break;
    const latest = new Map<string, AmbulanceStatus>();
    for (const change of dated) if (change.day <= day) latest.set(change.ambulanceId, change.status);
    const fleet = [...latest.values()].filter((status) => status !== "retired");
    if (fleet.length > 0 && !fleet.includes("in_service")) down += 1;
  }
  return down;
}
