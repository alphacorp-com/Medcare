// Structure of the Logistics page: tabs grouped by trade. UI only — every route checks the
// licence and the permission itself; hiding a tab never replaces that check.
export const TABS = ["overview", "depots", "articles", "requests", "consumption", "counts", "quotes", "orders", "receipts", "invoices", "finance", "accounting", "equipment", "recipes", "api"] as const;
export type LogisticsTab = (typeof TABS)[number];

export const GROUPS = [
  { id: "overview", tabs: ["overview"] },
  { id: "stock", tabs: ["depots", "articles", "requests", "consumption", "counts"] },
  { id: "purchasing", tabs: ["quotes", "orders", "receipts"] },
  { id: "finance", tabs: ["invoices", "finance", "accounting"] },
  { id: "setup", tabs: ["equipment", "recipes", "api"] },
] as const satisfies readonly { id: string; tabs: readonly LogisticsTab[] }[];
export type GroupId = (typeof GROUPS)[number]["id"];

// Their routes need the approval right (`validate`): without it the tab would only show an error.
const NEEDS_VALIDATE: readonly LogisticsTab[] = ["accounting", "api"];

export function visibleTabs(group: (typeof GROUPS)[number], canValidate: boolean): LogisticsTab[] {
  return group.tabs.filter((tab) => canValidate || !NEEDS_VALIDATE.includes(tab));
}

export function groupOf(tab: LogisticsTab) {
  return GROUPS.find((group) => (group.tabs as readonly LogisticsTab[]).includes(tab)) ?? GROUPS[0];
}
