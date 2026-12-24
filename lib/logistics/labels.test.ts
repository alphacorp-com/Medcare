import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_LABEL_COPIES, renderLabels } from "./labels";

describe("renderLabels", () => {
  it("escapes the article name and repeats the label", () => {
    const html = renderLabels({ title: `<img src=x onerror="alert(1)">`, subtitle: "Boîte", code: "MC23456789" }, 3)!;
    assert.ok(!html.includes("<img"));
    assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.equal(html.split('class="label"').length - 1, 3);
  });

  it("bounds the number of copies", () => {
    assert.equal(renderLabels({ title: "A", code: "X1" }, 0)!.split('class="label"').length - 1, 1);
    assert.equal(renderLabels({ title: "A", code: "X1" }, 10_000)!.split('class="label"').length - 1, MAX_LABEL_COPIES);
  });

  it("refuses a code Code 128 B cannot carry", () => {
    assert.equal(renderLabels({ title: "A", code: "é" }, 1), null);
  });
});
