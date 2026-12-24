// What a scan says. A barcode reader (USB/Bluetooth "keyboard" or camera) hands over raw text:
//  - a GS1 code (DataMatrix on medicines, GS1-128): GTIN (01), lot (10), expiry (17), serial (21)…
//  - an EAN-13 / EAN-8 / UPC-A / ITF-14: a GTIN alone;
//  - anything else: a code of the facility (internal label) or of a supplier, kept as is.
// A GTIN is stored as 14 digits, so the EAN-13 of a box and the GTIN inside its DataMatrix match.
// Pure functions: the same parsing runs in the browser (to fill lot and expiry) and on the server.

export const GS = "\u001d";
export const MAX_CODE_LENGTH = 64;

export type Scan = {
  // The key the code is stored and looked up under.
  code: string;
  kind: "gs1" | "gtin" | "internal";
  gtin?: string;
  lot?: string;
  // YYYY-MM-DD
  expiry?: string;
  serial?: string;
  // Read without any GS separator while it holds a lot or serial: if the reader dropped the
  // separators, a field placed after the lot may have been swallowed by it. The lot is to be checked.
  checkLot?: boolean;
};

// Application identifiers of fixed length (data length, without the identifier).
const FIXED: Record<string, number> = { "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };
// Variable-length ones met on health products; they end at a GS or at the end of the code.
const VARIABLE = ["10", "21", "22", "30", "37", "240", "241", "250", "251", "400", "710", "711", "712", "713", "714"];

export function gtinCheckDigitOk(digits: string): boolean {
  if (!/^\d{8,14}$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

// YYMMDD → YYYY-MM-DD; day 00 means the last day of the month (GS1 rule).
function gs1Date(value: string): string | undefined {
  if (!/^\d{6}$/.test(value)) return undefined;
  const year = 2000 + Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  let day = Number(value.slice(4, 6));
  if (month < 1 || month > 12) return undefined;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day === 0) day = lastDay;
  if (day > lastDay) return undefined;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Element string "01…17…10…" with GS between variable fields, or the printed "(01)…(17)…" form.
function gs1Fields(text: string): Map<string, string> | null {
  const fields = new Map<string, string>();
  if (text.startsWith("(")) {
    const parts = [...text.matchAll(/\((\d{2,4})\)([^(]*)/g)];
    if (parts.length === 0 || parts.map((p) => p[0]).join("") !== text) return null;
    for (const [, ai, value] of parts) fields.set(ai, value);
    return fields;
  }
  let rest = text;
  while (rest.length > 0) {
    if (rest.startsWith(GS)) { rest = rest.slice(1); continue; }
    const fixed = Object.keys(FIXED).find((ai) => rest.startsWith(ai));
    if (fixed) {
      const value = rest.slice(2, 2 + FIXED[fixed]);
      if (value.length !== FIXED[fixed] || !/^\d+$/.test(value)) return null;
      fields.set(fixed, value);
      rest = rest.slice(2 + FIXED[fixed]);
      continue;
    }
    const variable = VARIABLE.find((ai) => rest.startsWith(ai));
    if (!variable) return null;
    const end = rest.indexOf(GS);
    fields.set(variable, end < 0 ? rest.slice(variable.length) : rest.slice(variable.length, end));
    rest = end < 0 ? "" : rest.slice(end + 1);
  }
  return fields;
}

export function parseScan(raw: string): Scan | null {
  // Readers may prefix the symbology (]d2 DataMatrix, ]C1 GS1-128, ]Q3 QR, ]e0 DataBar…) and end with a newline.
  let text = raw.replace(/[\r\n]+$/g, "").replace(/^\s+|\s+$/g, "");
  const symbology = /^\][A-Za-z]\d/.exec(text)?.[0];
  if (symbology) text = text.slice(3);
  if (text.startsWith(GS)) text = text.slice(1);
  if (!text) return null;

  if (/^\d{8}$|^\d{12,14}$/.test(text) && gtinCheckDigitOk(text)) {
    const gtin = text.padStart(14, "0");
    return { code: gtin, kind: "gtin", gtin };
  }

  const gs1Hinted = symbology === "]d2" || symbology === "]C1" || symbology === "]e0" || text.includes(GS) || text.startsWith("(01)") || /^01\d{14}./.test(text);
  if (gs1Hinted) {
    const fields = gs1Fields(text);
    const gtin = fields?.get("01") ?? fields?.get("02");
    if (fields && gtin && gtinCheckDigitOk(gtin)) {
      const scan: Scan = { code: gtin, kind: "gs1", gtin };
      const lot = fields.get("10");
      if (lot) scan.lot = lot.slice(0, 60);
      const expiry = fields.get("17") && gs1Date(fields.get("17")!);
      if (expiry) scan.expiry = expiry;
      const serial = fields.get("21");
      if (serial) scan.serial = serial;
      if (!text.includes(GS) && !text.startsWith("(") && (lot || serial)) scan.checkLot = true;
      return scan;
    }
  }

  // Internal or supplier code: printable ASCII, stored as read.
  if (text.length > MAX_CODE_LENGTH || !/^[ -~]+$/.test(text)) return null;
  return { code: text, kind: "internal" };
}

// Shows what a reader sent, control characters included (reader test).
export function describeRaw(raw: string): string {
  return [...raw].map((c) => (c === GS ? "<GS>" : c === "\r" ? "<CR>" : c === "\n" ? "<LF>" : c === "\t" ? "<TAB>" : c.charCodeAt(0) < 32 ? `<${c.charCodeAt(0)}>` : c)).join("");
}
