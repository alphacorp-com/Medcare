"use client";

import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { PageLoader } from "@/components/shared/page-loader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUrlTab } from "@/hooks/use-url-tab";
import { useAppStore } from "@/lib/store/useAppStore";
import { ApiKeysTab } from "./_components/ApiKeysTab";
import { EquipmentTab } from "./_components/EquipmentTab";
import { RecipesTab } from "./_components/RecipesTab";
import { AccountingTab } from "./_components/AccountingTab";
import { ConsumptionTab } from "./_components/ConsumptionTab";
import { CountsTab } from "./_components/CountsTab";
import { DepotsTab } from "./_components/DepotsTab";
import { FinanceTab } from "./_components/FinanceTab";
import { InvoicesTab } from "./_components/InvoicesTab";
import { ArticlesTab } from "./_components/ArticlesTab";
import { OrdersTab } from "./_components/OrdersTab";
import { QuotesTab } from "./_components/QuotesTab";
import { ReceiptsTab } from "./_components/ReceiptsTab";
import { RequestsTab } from "./_components/RequestsTab";
import { OverviewTab } from "./_components/OverviewTab";
import { GROUPS, TABS, groupOf, visibleTabs, type LogisticsTab } from "@/lib/logistics/navigation";

function LogisticsContent() {
  const t = useTranslations("logistics");
  const tc = useTranslations("common");
  const [tab, setTab] = useUrlTab(TABS, "overview");
  const hasModule = useAppStore((state) => state.hasModule);
  // UI only: the routes check the licence and the permission server-side.
  const hasPermission = useAppStore((state) => state.hasPermission);
  // The expanded desktop sidebar already lists the sections.
  const isMobile = useIsMobile();
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed);
  const showSections = isMobile || sidebarCollapsed;
  const canValidate = hasPermission("MODULE_LOGISTICS", "validate");

  if (!hasModule("MODULE_LOGISTICS")) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{tc("restricted_access")}</h2>
          <p className="mt-2 text-sm text-slate-500">{t("description")}</p>
          <p className="mt-4 text-xs font-medium text-blue-600">{tc("contact_admin")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t("module_title")}</h1>
        <p className="text-xs text-slate-500">{t("description")}</p>
      </div>
      <Tabs value={tab} onValueChange={(value) => setTab(value as LogisticsTab)}>
        {showSections && (
          <nav aria-label={t("groups_label")} className="flex gap-1 overflow-x-auto border-b border-slate-200">
            {GROUPS.map((group) => {
              const current = group.id === groupOf(tab).id;
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-current={current ? "page" : undefined}
                  onClick={() => setTab(visibleTabs(group, canValidate)[0])}
                  className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${current ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                  {tc(`nav_logistics_${group.id}`)}
                </button>
              );
            })}
          </nav>
        )}
        {visibleTabs(groupOf(tab), canValidate).length > 1 && (
          <div className="overflow-x-auto">
            <TabsList>
              {visibleTabs(groupOf(tab), canValidate).map((id) => (
                <TabsTrigger key={id} value={id}>{t(`${id}.tab`)}</TabsTrigger>
              ))}
            </TabsList>
          </div>
        )}
        <TabsContent value="overview"><OverviewTab onOpen={setTab} /></TabsContent>
        <TabsContent value="depots"><DepotsTab canUpdate={hasPermission("MODULE_LOGISTICS", "update")} /></TabsContent>
        <TabsContent value="articles">
          <ArticlesTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} />
        </TabsContent>
        <TabsContent value="quotes"><QuotesTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} /></TabsContent>
        <TabsContent value="orders">
          <OrdersTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} canApprove={hasPermission("MODULE_LOGISTICS", "validate")} />
        </TabsContent>
        <TabsContent value="receipts"><ReceiptsTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} /></TabsContent>
        <TabsContent value="requests">
          <RequestsTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} canApprove={hasPermission("MODULE_LOGISTICS", "validate")} />
        </TabsContent>
        <TabsContent value="consumption"><ConsumptionTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} /></TabsContent>
        <TabsContent value="counts">
          <CountsTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} canApprove={hasPermission("MODULE_LOGISTICS", "validate")} />
        </TabsContent>
        <TabsContent value="invoices">
          <InvoicesTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} canApprove={hasPermission("MODULE_LOGISTICS", "validate")} />
        </TabsContent>
        <TabsContent value="finance"><FinanceTab /></TabsContent>
        <TabsContent value="accounting"><AccountingTab canManage={hasPermission("MODULE_LOGISTICS", "validate")} /></TabsContent>
        <TabsContent value="equipment"><EquipmentTab canCreate={hasPermission("MODULE_LOGISTICS", "create")} canUpdate={hasPermission("MODULE_LOGISTICS", "update")} /></TabsContent>
        <TabsContent value="recipes"><RecipesTab canUpdate={hasPermission("MODULE_LOGISTICS", "update")} /></TabsContent>
        <TabsContent value="api"><ApiKeysTab canManage={hasPermission("MODULE_LOGISTICS", "validate")} /></TabsContent>
      </Tabs>
    </div>
  );
}

export default function LogisticsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <LogisticsContent />
    </Suspense>
  );
}
