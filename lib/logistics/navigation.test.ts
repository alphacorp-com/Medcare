import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GROUPS, TABS, groupOf, visibleTabs } from "./navigation";

describe("logistics navigation", () => {
  it("puts every tab in exactly one group", () => {
    const grouped = GROUPS.flatMap((group) => [...group.tabs]);
    assert.deepEqual([...grouped].sort(), [...TABS].sort());
  });

  it("finds the group of a tab", () => {
    assert.equal(groupOf("orders").id, "purchasing");
    assert.equal(groupOf("overview").id, "overview");
  });

  it("hides the tabs that need the approval right from the others", () => {
    const setup = GROUPS.find((g) => g.id === "setup")!;
    assert.deepEqual(visibleTabs(setup, false), ["equipment", "recipes"]);
    assert.deepEqual(visibleTabs(setup, true), ["equipment", "recipes", "api"]);
  });
});
