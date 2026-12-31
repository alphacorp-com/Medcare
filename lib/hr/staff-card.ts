// The staff card (docs/adr/0023): what its QR code holds and how a scan is read. Pure,
// unit-tested in staff-card.test.ts.
//
// Like the patient card (docs/adr/0015), the code opens nothing by itself: it holds the
// identifier of the person's line in the staff register, and reading it only spares a search.
// The lookup still needs a signed-in user allowed to see that staff file, in their facility.

// "S" for staff, next to the patient card's "MEDCARE:P:": each reader refuses the other card.
export const STAFF_CARD_PREFIX = "MEDCARE:S:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The text of the QR code, or null for an identifier that cannot be put on a card.
export function staffCardPayload(staffMemberId: string): string | null {
  return UUID.test(staffMemberId) ? `${STAFF_CARD_PREFIX}${staffMemberId.toLowerCase()}` : null;
}

// The staff identifier read from a card. Null for anything else: unlike a patient number, an
// identifier is never typed by hand, so the prefix is required.
export function parseStaffCardScan(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text.toUpperCase().startsWith(STAFF_CARD_PREFIX)) return null;
  const id = text.slice(STAFF_CARD_PREFIX.length);
  return UUID.test(id) ? id.toLowerCase() : null;
}
