"use client";

import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useUrlTab } from "@/hooks/use-url-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, shouldRetry } from "@/lib/api-client";
import { CounterView } from "./_components/CounterView";
import { SettingsTab } from "./_components/SettingsTab";
import { TeamTab } from "./_components/TeamTab";
import { currentMonth, MonthPicker, TIME_KEYS, useTimeError, type Counter, type Period, type Rights, type Settings } from "./_components/shared";

const TABS = ["mine", "team", "settings"] as const;
type Me = { configured: boolean; rights: Rights; period: Period | null; counter: Counter | null };

// Working time (docs/adr/0022). Everyone sees their own hours; the team needs MODULE_HR read
// and the rules an administrator. The server returns these rights and checks them again.
function WorkingTimeContent() {
  const t = useTranslations("workingTime");
  const timeError = useTimeError();
  const [tab, setTab] = useUrlTab(TABS, "mine");
  const [month, setMonth] = useState(currentMonth);
  const me = useQuery({ queryKey: [TIME_KEYS.me, month], queryFn: () => apiFetch<{ data: Me }>(`/api/v1/hr/working-time/me?month=${month}`), retry: shouldRetry, placeholderData: (previous) => previous });
  const settings = useQuery({ queryKey: [TIME_KEYS.settings], queryFn: () => apiFetch<{ data: Settings }>("/api/v1/hr/working-time/settings"), enabled: me.data?.data.rights.manageSettings === true });

  if (me.isLoading) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>;
  if (me.isError || !me.data) return <p className="p-6 text-sm text-slate-500">{timeError(me.error)}</p>;

  const { configured, rights, period, counter } = me.data.data;
  const visible: Record<(typeof TABS)[number], boolean> = { mine: true, team: rights.seeTeam && configured, settings: rights.manageSettings };
  const activeTab = visible[tab] ? tab : "mine";

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{t("title")}</h1>
        <p className="text-xs text-slate-500">{t("subtitle")}</p>
      </div>
      <Tabs value={activeTab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList>
          {TABS.filter((name) => visible[name]).map((name) => <TabsTrigger key={name} value={name}>{t(`tab_${name}`)}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="mine" className="max-w-3xl space-y-3 pt-4">
          {!configured ? (
            <p className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{rights.manageSettings ? t("not_configured_admin") : t("not_configured")}</p>
          ) : (
            <>
              <MonthPicker month={month} onChange={setMonth} period={period} />
              {counter ? <CounterView counter={counter} canAdjust={false} /> : <p className="text-xs italic text-slate-400">{t("no_shift")}</p>}
            </>
          )}
        </TabsContent>
        {visible.team && <TabsContent value="team" className="pt-4"><TeamTab month={month} onMonth={setMonth} /></TabsContent>}
        {visible.settings && (
          <TabsContent value="settings" className="pt-4">
            {settings.data ? <SettingsTab key={settings.dataUpdatedAt} settings={settings.data.data} /> : settings.isError ? <p className="text-xs text-red-600">{timeError(settings.error)}</p> : <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

// The active tab lives in the URL (?tab=, see useUrlTab), which needs a Suspense boundary.
export default function WorkingTimePage() {
  return (
    <Suspense fallback={null}>
      <WorkingTimeContent />
    </Suspense>
  );
}
