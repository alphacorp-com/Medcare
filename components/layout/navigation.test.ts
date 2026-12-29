import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GROUPS, TABS, visibleTabs } from "@/lib/logistics/navigation";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import { NAV_ITEMS, isNavChildActive } from "./navigation";

const childrenOf = (name: string) => NAV_ITEMS.find((item) => item.name === name)?.children ?? [];
const activeNames = (name: string, pathname: string, tab: string | null) => {
  const children = childrenOf(name);
  return children.filter((c) => isNavChildActive(c, children, pathname, tab)).map((c) => c.name);
};

describe("sidebar: Logistics sections", () => {
  it("highlights exactly the section of every tab", () => {
    for (const tab of TABS) {
      const group = GROUPS.find((g) => (g.tabs as readonly string[]).includes(tab))!;
      assert.deepEqual(activeNames("logistics", "/logistics", tab), [`nav_logistics_${group.id}`], tab);
    }
  });

  it("highlights the overview when the URL has no tab, as the page does", () => {
    assert.deepEqual(activeNames("logistics", "/logistics", null), ["nav_logistics_overview"]);
  });

  it("opens each section on a tab visible without the approval right", () => {
    childrenOf("logistics").forEach((child, i) => {
      assert.equal(child.href, `/logistics?tab=${visibleTabs(GROUPS[i], false)[0]}`);
    });
  });

  it("highlights nothing on another page", () => {
    assert.deepEqual(activeNames("logistics", "/pharmacy", "inventory"), []);
  });
});

describe("sidebar: other modules", () => {
  it("still match a single tab or page", () => {
    assert.deepEqual(activeNames("pharmacy", "/pharmacy", "inventory"), ["nav_inventory"]);
    assert.deepEqual(activeNames("pharmacy", "/pharmacy", null), ["nav_prescriptions"]);
    assert.deepEqual(activeNames("stays", "/consultations", null), ["consultations"]);
    assert.deepEqual(activeNames("rma3_entry", "/rma3-entry", "civil"), ["nav_rma3_civil"]);
  });

  it("have a label in both languages for every entry", () => {
    for (const item of NAV_ITEMS) {
      for (const { name } of [item, ...(item.children ?? [])]) {
        assert.ok(name in fr.common, `fr: ${name}`);
        assert.ok(name in en.common, `en: ${name}`);
      }
    }
  });
});
