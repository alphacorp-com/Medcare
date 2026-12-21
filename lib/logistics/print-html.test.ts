import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, renderDocument, type PrintableDocument } from "./print-html";

const doc: PrintableDocument = {
  title: "Bon de commande",
  number: "BC-2026-0001",
  facility: { name: "Clinique <b>X</b>" },
  meta: [["Fournisseur", 'Alpha "&" Co']],
  columns: [{ label: "Article" }, { label: "Qté", align: "right" }],
  rows: [["<script>alert(1)</script>", "3"]],
  totals: [["Total", "15 000"]],
  notes: { label: "Remarques", text: "a < b" },
  signatures: ["Établi par", "Approuvé par"],
};

describe("escapeHtml", () => {
  it("escapes the five characters that can open markup or an attribute", () => {
    assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("renderDocument", () => {
  const html = renderDocument(doc);

  it("never lets user text through as markup", () => {
    assert.ok(!html.includes("<script>"));
    assert.ok(!html.includes("<b>X</b>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes("Alpha &quot;&amp;&quot; Co"));
  });

  it("carries the number, the totals and one signature box per role", () => {
    assert.ok(html.includes("BC-2026-0001"));
    assert.ok(html.includes("15 000"));
    assert.equal(html.split('class="signature"').length - 1, 2);
  });

  it("leaves the notes out when there are none", () => {
    assert.ok(!renderDocument({ ...doc, notes: null }).includes('class="notes"'));
  });
});
