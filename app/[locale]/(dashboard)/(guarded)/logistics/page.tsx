"use client";

import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { PageLoader } from "@/components/shared/page-loader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const TABS = ["depots", "articles", "quotes", "orders", "receipts", "requests", "consumption", "counts", "invoices", "finance", "accounting", "equipment", "recipes", "api"] as const;

function LogisticsContent() {
  const t = useTranslations("logistics");
  const tc = useTranslations("common");
  const [tab, setTab] = useUrlTab(TABS, "depots");
  const hasModule = useAppStore((state) => state.hasModule);
  // UI only: the routes check the licence and the permission server-side.
  const hasPermission = useAppStore((state) => state.hasPermission);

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
      <Tabs value={tab} onValueChange={(value) => setTab(value as (typeof TABS)[number])}>
        <TabsList>
          <TabsTrigger value="depots">{t("depots.tab")}</TabsTrigger>
          <TabsTrigger value="articles">{t("articles.tab")}</TabsTrigger>
          <TabsTrigger value="quotes">{t("quotes.tab")}</TabsTrigger>
          <TabsTrigger value="orders">{t("orders.tab")}</TabsTrigger>
          <TabsTrigger value="receipts">{t("receipts.tab")}</TabsTrigger>
          <TabsTrigger value="requests">{t("requests.tab")}</TabsTrigger>
          <TabsTrigger value="consumption">{t("consumption.tab")}</TabsTrigger>
          <TabsTrigger value="counts">{t("counts.tab")}</TabsTrigger>
          <TabsTrigger value="invoices">{t("invoices.tab")}</TabsTrigger>
          <TabsTrigger value="finance">{t("finance.tab")}</TabsTrigger>
          <TabsTrigger value="accounting">{t("accounting.tab")}</TabsTrigger>
          <TabsTrigger value="equipment">{t("equipment.tab")}</TabsTrigger>
          <TabsTrigger value="recipes">{t("recipes.tab")}</TabsTrigger>
          <TabsTrigger value="api">{t("api.tab")}</TabsTrigger>
        </TabsList>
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
