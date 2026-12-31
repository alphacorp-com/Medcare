// The patient card (docs/adr/0015): what its QR code holds and how a scan is read. Pure,
// unit-tested in card.test.ts.
//
// The code holds the patient number (IPP) and nothing else: no name, no birth date, no
// secret. Reading it only spares typing the number: the lookup still needs a signed-in user
// with the right to read patients, and only finds a patient of that user's facility. A lost
// card therefore opens nothing, which is why a card has no revocation.

// Marks the code as a MedCare patient card, so another QR code is refused instead of being
// searched as a number, and so a staff card can get its own letter later.
export const CARD_PREFIX = "MEDCARE:P:";

// Patient.ipp is VarChar(20). MedCare issues "10" + 7 digits, but an imported number may hold
// letters, dashes, dots or slashes.
const IPP_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/;

export function isCardIpp(value: string): boolean {
  return IPP_PATTERN.test(value);
}

// The text of the QR code, or null for a number that cannot be put on a card.
export function cardPayload(ipp: string): string | null {
  return isCardIpp(ipp) ? `${CARD_PREFIX}${ipp}` : null;
}

// The IPP read from a card, or typed by hand in the scan field (a bare number is accepted:
// the camera may be unavailable). Null for anything else.
export function parseCardScan(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const ipp = text.toUpperCase().startsWith(CARD_PREFIX) ? text.slice(CARD_PREFIX.length) : text;
  return isCardIpp(ipp) ? ipp : null;
}
