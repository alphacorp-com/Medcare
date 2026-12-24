// Code 128 (subset B: printable ASCII) for the facility's own labels, drawn as SVG. Readers of any
// brand read it; it carries the internal code of an article that has no manufacturer barcode.

// Bar/space widths of each symbol value (0–102), then Start B (104) and Stop.
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232",
];
export const CODE128_PATTERNS = PATTERNS;
const START_B = 104;
const STOP = "2331112";

// Symbol values of the text, with its check symbol; null when a character is outside subset B.
export function code128Values(text: string): number[] | null {
  if (!text || ![...text].every((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 126)) return null;
  const data = [...text].map((c) => c.charCodeAt(0) - 32);
  const check = data.reduce((sum, value, i) => sum + value * (i + 1), START_B) % 103;
  return [START_B, ...data, check];
}

// Module widths, bar first, alternating bar/space; null when the text cannot be encoded.
export function code128Widths(text: string): number[] | null {
  const values = code128Values(text);
  if (!values) return null;
  return [...values.map((v) => PATTERNS[v]).join(""), ...STOP].map(Number);
}

export function code128Svg(text: string, { module = 2, height = 60 } = {}): string | null {
  const widths = code128Widths(text);
  if (!widths) return null;
  const quiet = 10 * module;
  let x = quiet;
  const bars: string[] = [];
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w * module}" height="${height}"/>`);
    x += w * module;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${x + quiet}" height="${height}" viewBox="0 0 ${x + quiet} ${height}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${bars.join("")}</g></svg>`;
}
