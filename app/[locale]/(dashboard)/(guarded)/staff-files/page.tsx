"use client";

import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useUrlTab } from "@/hooks/use-url-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, shouldRetry } from "@/lib/api-client";
import { FilesTab } from "./_components/FilesTab";
import { StaffFileView } from "./_components/StaffFileView";
import { FILE_KEYS, useFileError, type StaffFile } from "./_components/shared";

const TABS = ["mine", "all", "deadlines"] as const;

// Staff files (docs/adr/0021). Everyone sees their own file; the two other tabs need
// MODULE_HR read, which the server returns and every route checks again.
function StaffFilesContent() {
  const t = useTranslations("staffFile");
  const fileError = useFileError();
  const [tab, setTab] = useUrlTab(TABS, "mine");
  const me = useQuery({ queryKey: [FILE_KEYS.me], queryFn: () => apiFetch<{ data: { file: StaffFile | null; rights: { seeAll: boolean } } }>("/api/v1/hr/staff-files/me"), retry: shouldRetry });

  if (me.isLoading) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>;
  if (me.isError || !me.data) return <p className="p-6 text-sm text-slate-500">{fileError(me.error)}</p>;

  const { file, rights } = me.data.data;
  const activeTab = rights.seeAll ? tab : "mine";

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{t("title")}</h1>
        <p className="text-xs text-slate-500">{t("subtitle")}</p>
      </div>
      <Tabs value={activeTab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList>
          {TABS.filter((name) => name === "mine" || rights.seeAll).map((name) => <TabsTrigger key={name} value={name}>{t(`tab_${name}`)}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="mine" className="max-w-3xl pt-4">
          {file ? <StaffFileView file={file} /> : <p className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{t("not_linked")}</p>}
        </TabsContent>
        {rights.seeAll && <TabsContent value="all" className="pt-4"><FilesTab onlyDeadlines={false} /></TabsContent>}
        {rights.seeAll && <TabsContent value="deadlines" className="pt-4"><FilesTab onlyDeadlines /></TabsContent>}
      </Tabs>
    </div>
  );
}

// The active tab lives in the URL (?tab=, see useUrlTab), which needs a Suspense boundary.
export default function StaffFilesPage() {
  return (
    <Suspense fallback={null}>
      <StaffFilesContent />
    </Suspense>
  );
}
