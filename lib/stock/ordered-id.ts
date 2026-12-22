import { randomBytes } from "node:crypto";

// UUID v7: the first 48 bits are the time in milliseconds, so ids sort in creation order. Several
// movements of one transaction share their created_at (the transaction's start) and their date:
// the id is what keeps them in the order they were written (FEFO allocations, a transfer's two
// legs…). Within a millisecond a 12-bit counter keeps the order strict, in this process; the
// stock engine locks the article, so two processes never write the same article's journal at once.
let lastMs = 0;
let counter = 0;

export function orderedId(now = Date.now()): string {
  if (now > lastMs) {
    lastMs = now;
    counter = 0;
  } else if (++counter > 0xfff) {
    // More than 4096 ids in one millisecond (or the clock went back): move on to the next one.
    lastMs += 1;
    counter = 0;
  }
  const random = randomBytes(8);
  random[0] = (random[0] & 0x3f) | 0x80; // variant 10
  const hex = lastMs.toString(16).padStart(12, "0") + "7" + counter.toString(16).padStart(3, "0") + random.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
