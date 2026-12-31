// The QR code of a patient card as a drawing, for the PDF template (which has no canvas):
// the library computes the modules, this file turns them into horizontal dark runs.

import qrcode from "qrcode-generator";

export interface QrRun {
  row: number;
  column: number;
  length: number;
}

export interface QrMatrix {
  // Modules per side, without the quiet zone (the template adds it).
  size: number;
  runs: QrRun[];
}

// Level M restores about 15 % of a damaged code: a card lives in a pocket. Type 0 lets the
// library pick the smallest code that holds the text.
export function qrMatrix(text: string): QrMatrix {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  const runs: QrRun[] = [];
  for (let row = 0; row < size; row++) {
    let start = -1;
    for (let column = 0; column <= size; column++) {
      const dark = column < size && code.isDark(row, column);
      if (dark && start === -1) start = column;
      if (!dark && start !== -1) {
        runs.push({ row, column: start, length: column - start });
        start = -1;
      }
    }
  }
  return { size, runs };
}
