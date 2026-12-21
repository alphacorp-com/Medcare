// Printable documents (purchase order, goods receipt) as a standalone HTML page. Pure, so the
// escaping — the only security-relevant part: names, notes and reasons are user input — is
// unit-tested in print-html.test.ts.

export interface PrintableDocument {
  title: string;
  number: string;
  facility: { name: string; address?: string | null; phone?: string | null };
  meta: [label: string, value: string][];
  columns: { label: string; align?: "left" | "right" }[];
  rows: string[][];
  totals?: [label: string, value: string][];
  notes?: { label: string; text: string } | null;
  signatures: string[];
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const e = escapeHtml;

export function renderDocument(doc: PrintableDocument): string {
  const head = doc.columns.map((c) => `<th class="${c.align ?? "left"}">${e(c.label)}</th>`).join("");
  const body = doc.rows.map((row) => `<tr>${row.map((cell, i) => `<td class="${doc.columns[i]?.align ?? "left"}">${e(cell)}</td>`).join("")}</tr>`).join("");
  const totals = (doc.totals ?? []).map(([label, value]) => `<p class="total"><span>${e(label)}</span> <strong>${e(value)}</strong></p>`).join("");
  const signatures = doc.signatures.map((label) => `<div class="signature"><span>${e(label)}</span></div>`).join("");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${e(doc.title)} ${e(doc.number)}</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 24px; }
  header { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; }
  h1 { font-size: 18px; margin: 0; } h2 { font-size: 14px; margin: 0 0 4px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 12px 0; }
  dt { color: #555; } dd { margin: 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #999; padding: 4px 6px; } th { background: #eee; }
  .left { text-align: left; } .right { text-align: right; }
  .total { text-align: right; margin: 6px 0 0; font-size: 13px; }
  .notes { margin-top: 12px; white-space: pre-wrap; }
  .signatures { display: flex; gap: 24px; margin-top: 48px; }
  .signature { flex: 1; border-top: 1px solid #111; padding-top: 4px; }
</style></head>
<body>
<header>
  <div><h2>${e(doc.facility.name)}</h2><div>${e(doc.facility.address ?? "")}</div><div>${e(doc.facility.phone ?? "")}</div></div>
  <div style="text-align:right"><h1>${e(doc.title)}</h1><div>${e(doc.number)}</div></div>
</header>
<dl>${doc.meta.map(([label, value]) => `<dt>${e(label)}</dt><dd>${e(value)}</dd>`).join("")}</dl>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
${totals}
${doc.notes ? `<p class="notes"><strong>${e(doc.notes.label)}</strong> ${e(doc.notes.text)}</p>` : ""}
<div class="signatures">${signatures}</div>
</body></html>`;
}
