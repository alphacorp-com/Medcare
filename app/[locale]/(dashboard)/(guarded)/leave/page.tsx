"use client";

import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useUrlTab } from "@/hooks/use-url-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, shouldRetry } from "@/lib/api-client";
import { MyLeaveTab } from "./_components/MyLeaveTab";
import { RequestsTab } from "./_components/RequestsTab";
import { CalendarTab } from "./_components/CalendarTab";
import { BalancesTab } from "./_components/BalancesTab";
import { TypesTab } from "./_components/TypesTab";
import { LEAVE_KEYS, useLeaveError, type MyLeave } from "./_components/shared";

const TABS = ["mine", "requests", "calendar", "balances", "types"] as const;

// Staff leave (docs/adr/0020). Everyone sees "My leave"; the other tabs follow the rights the
// server returns, and every route checks them again.
function LeavePageContent() {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const [tab, setTab] = useUrlTab(TABS, "mine");
  const year = new Date().getFullYear();
  const me = useQuery({ queryKey: [LEAVE_KEYS.me, year], queryFn: () => apiFetch<{ data: MyLeave }>(`/api/v1/hr/leave/me?year=${year}`), retry: shouldRetry });

  if (me.isLoading) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>;
  if (me.isError || !me.data) return <p className="p-6 text-sm text-slate-500">{leaveError(me.error)}</p>;

  const data = me.data.data;
  const rights = data.rights;
  const visible: Record<(typeof TABS)[number], boolean> = { mine: true, requests: rights.seeTeam, calendar: rights.seeTeam, balances: rights.seeBalances, types: rights.manageTypes };
  const activeTab = visible[tab] ? tab : "mine";

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{t("title")}</h1>
        <p className="text-xs text-slate-500">{t("subtitle")}</p>
      </div>
      <Tabs value={activeTab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList>
          {TABS.filter((name) => visible[name]).map((name) => (
            <TabsTrigger key={name} value={name}>{t(`tab_${name}`)}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="mine" className="pt-4"><MyLeaveTab data={data} /></TabsContent>
        {visible.requests && <TabsContent value="requests" className="pt-4"><RequestsTab canFileForOthers={rights.fileForOthers} /></TabsContent>}
        {visible.calendar && <TabsContent value="calendar" className="pt-4"><CalendarTab /></TabsContent>}
        {visible.balances && <TabsContent value="balances" className="pt-4"><BalancesTab canSet={rights.setBalances} /></TabsContent>}
        {visible.types && <TabsContent value="types" className="pt-4"><TypesTab /></TabsContent>}
      </Tabs>
    </div>
  );
}

// The active tab lives in the URL (?tab=, see useUrlTab), which needs a Suspense boundary.
export default function LeavePage() {
  return (
    <Suspense fallback={null}>
      <LeavePageContent />
    </Suspense>
  );
}
