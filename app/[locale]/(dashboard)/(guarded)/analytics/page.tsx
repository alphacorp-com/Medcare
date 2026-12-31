"use client";

import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { useUrlTab } from "@/hooks/use-url-tab";
import { useAppStore } from "@/lib/store/useAppStore";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendsTab } from "./_components/TrendsTab";
import { ExportsTab } from "./_components/ExportsTab";

// Data and trends (MODULE_ANALYTICS): the facility's monthly series, and anonymised exports
// meant to leave it (docs/adr/0014). The rights shown here are a convenience: every route
// checks them again.
function AnalyticsPageContent() {
  const t = useTranslations("analytics");
  const canRead = useAppStore((state) => state.hasPermission("MODULE_ANALYTICS", "read"));
  const canExport = useAppStore((state) => state.hasPermission("MODULE_ANALYTICS", "validate"));
  const [tab, setTab] = useUrlTab(["trends", "exports"] as const, "trends");

  if (!canRead) return <p className="p-6 text-sm text-slate-500">{t("no_access")}</p>;
  const activeTab = tab === "exports" && !canExport ? "trends" : tab;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{t("title")}</h1>
        <p className="text-xs text-slate-500">{t("subtitle")}</p>
      </div>
      <Tabs value={activeTab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList>
          <TabsTrigger value="trends">{t("tab_trends")}</TabsTrigger>
          {canExport && <TabsTrigger value="exports">{t("tab_exports")}</TabsTrigger>}
        </TabsList>
        <TabsContent value="trends" className="pt-4">
          <TrendsTab />
        </TabsContent>
        {canExport && (
          <TabsContent value="exports" className="pt-4">
            <ExportsTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

// The active tab lives in the URL (?tab=, see useUrlTab), which needs a Suspense boundary.
export default function AnalyticsPage() {
  return (
    <Suspense fallback={null}>
      <AnalyticsPageContent />
    </Suspense>
  );
}
