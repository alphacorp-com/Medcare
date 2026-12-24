// Sheet of barcode labels (Code 128) to print on A4 or on a label printer. Pure: the article name
// is user input and is escaped (tested in labels.test.ts).
import { code128Svg } from "@/lib/logistics/code128";
import { escapeHtml as e } from "@/lib/logistics/print-html";

export const MAX_LABEL_COPIES = 200;

export type Label = { title: string; subtitle?: string | null; code: string };

export function renderLabels(label: Label, copies: number): string | null {
  const svg = code128Svg(label.code, { module: 2, height: 50 });
  if (!svg) return null;
  const count = Math.min(Math.max(1, Math.floor(copies)), MAX_LABEL_COPIES);
  const one = `<div class="label"><p class="title">${e(label.title)}</p>${label.subtitle ? `<p class="sub">${e(label.subtitle)}</p>` : ""}${svg}<p class="code">${e(label.code)}</p></div>`;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${e(label.code)}</title>
<style>
  @page { margin: 8mm; }
  body { font-family: Arial, sans-serif; margin: 0; }
  .sheet { display: flex; flex-wrap: wrap; gap: 4mm; }
  .label { width: 62mm; border: 1px dashed #bbb; padding: 2mm; text-align: center; break-inside: avoid; }
  .label svg { max-width: 100%; height: 14mm; }
  .title { font-size: 9pt; font-weight: bold; margin: 0 0 1mm; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .sub { font-size: 7pt; margin: 0 0 1mm; }
  .code { font-family: monospace; font-size: 8pt; margin: 1mm 0 0; letter-spacing: 1px; }
</style></head>
<body><div class="sheet">${Array.from({ length: count }, () => one).join("")}</div></body></html>`;
}
