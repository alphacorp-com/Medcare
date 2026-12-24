// Where a scanned article lands in a form. Pure: the forms call these with their current lines.

type Draft = { itemId: string; packagingId: string; quantity: string; lotNumber: string; expiryDate: string };
type Hit = { itemId: string; packagingId: string | null };
type ScanData = { lot?: string; expiry?: string };

const plusOne = (quantity: string) => String((Number(quantity) || 0) + 1);

// Adds one of the scanned article (in the scanned packaging) to a lines form. With lots (receipt
// without order), a code carrying a lot goes on the line of that lot, filling lot and expiry.
export function addScannedLine<T extends Draft>(lines: T[], hit: Hit, scan: ScanData, withLots: boolean, blank: () => T): T[] {
  const packagingId = hit.packagingId ?? "";
  const sameArticle = (line: T) => line.itemId === hit.itemId && line.packagingId === packagingId;
  const lot = withLots ? scan.lot : undefined;
  const index = lines.findIndex((line) => sameArticle(line) && (!lot || line.lotNumber === lot || line.lotNumber === ""));
  const fill = (line: T): T => ({
    ...line,
    ...(lot && !line.lotNumber ? { lotNumber: lot } : {}),
    ...(withLots && scan.expiry && !line.expiryDate ? { expiryDate: scan.expiry } : {}),
  });
  if (index >= 0) return lines.map((line, i) => (i === index ? fill({ ...line, quantity: plusOne(line.quantity) }) : line));
  const fresh = fill({ ...blank(), itemId: hit.itemId, packagingId, quantity: "1" });
  const empty = lines.findIndex((line) => line.itemId === "");
  return empty >= 0 ? lines.map((line, i) => (i === empty ? fresh : line)) : [...lines, fresh];
}

type OrderLineInfo = { id: string; itemId: string; packagingId: string | null; unitsPerPackage: number; orderedUnits: number; receivedUnits: number };
type HitWithUnits = Hit & { unitsPerPackage: number | null };

// Receipt against an order: the order line a scan counts on, and by how much (in the line's
// ordered unit). Same packaging first; a box scanned on a line ordered in stock units counts its
// content; anything else (a unit scanned on a line ordered by the box) is left to the user.
export function receiptTarget(lines: OrderLineInfo[], hit: HitWithUnits, entered: Record<string, number>): { lineId: string; increment: number } | null {
  const room = (line: OrderLineInfo) => line.orderedUnits - line.receivedUnits - (entered[line.id] ?? 0) * line.unitsPerPackage;
  const exact = lines.find((line) => line.itemId === hit.itemId && (line.packagingId ?? null) === hit.packagingId && room(line) > 0);
  if (exact) return { lineId: exact.id, increment: 1 };
  if (hit.packagingId && hit.unitsPerPackage) {
    const inUnits = lines.find((line) => line.itemId === hit.itemId && line.packagingId === null && room(line) > 0);
    if (inUnits) return { lineId: inUnits.id, increment: hit.unitsPerPackage };
  }
  return null;
}
