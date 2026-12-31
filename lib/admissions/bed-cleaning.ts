// A bed a patient actually lay in is not free when the patient leaves: it waits for cleaning
// and is offered to no admission until someone on the ward declares it ready (docs/adr/0018).
// A bed that was only reserved (deposit never paid) was never slept in: it goes straight back
// to "available" and does not use this.

// What a vacated bed becomes. `satisfies` is left to the callers' Prisma types.
export function vacatedBedData(now: Date = new Date()) {
  return { status: "cleaning" as const, currentStayId: null, cleaningSince: now };
}

// What a cleaned bed becomes.
export const CLEANED_BED_DATA = { status: "available" as const, cleaningSince: null };

// Whole minutes the bed waited, for the audit trail. Null when the start is unknown (a bed put
// in "cleaning" by hand before this column existed) or in the future (clock skew).
export function cleaningMinutes(since: Date | null, now: Date): number | null {
  if (!since) return null;
  const elapsed = now.getTime() - since.getTime();
  return elapsed < 0 ? null : Math.floor(elapsed / 60_000);
}
