"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { JSON_HEADERS } from "./depots";
import { QueryState, useLogisticsError } from "./query-state";

type Key = { id: string; name: string; keyPrefix: string; expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; createdAt: string };

const KEY = ["logistics", "api-keys"];

export function ApiKeysTab({ canManage }: { canManage: boolean }) {
  const t = useTranslations("logistics.api");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  // The new key is shown once, here, and forgotten when the person leaves the tab.
  const [created, setCreated] = useState<string | null>(null);
  const query = useQuery({ queryKey: KEY, queryFn: () => apiFetch<{ data: Key[] }>("/api/v1/logistics/api-keys"), enabled: canManage, gcTime: 0 });
  const create = useMutation({
    mutationFn: () => apiFetch<{ data: { key: string } }>("/api/v1/logistics/api-keys", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name, expiresAt: expiresAt || null }) }),
    onSuccess: async (res) => {
      setCreated(res.data.key);
      setName("");
      setExpiresAt("");
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (error) => toast.error(message(error)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/logistics/api-keys/${id}/revoke`, { method: "POST", headers: JSON_HEADERS, body: "{}" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: (error) => toast.error(message(error)),
  });
  if (!canManage) return <p className="rounded border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">{t("restricted")}</p>;
  const keys = query.data?.data ?? [];
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">{t("help")}</p>
      <p className="text-xs text-slate-600">{t("docs")} <a className="font-medium text-blue-600 hover:underline" href="/api/public/v1/openapi.json" target="_blank" rel="noreferrer">openapi.json</a></p>
      {created && (
        <div role="status" className="space-y-1 rounded border border-green-200 bg-green-50 p-3 text-xs text-green-900">
          <p className="font-medium">{t("copy_now")}</p>
          <code className="block break-all rounded bg-white p-2 text-[11px]">{created}</code>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigator.clipboard.writeText(created).then(() => toast.success(t("copied")))}>{t("copy")}</Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setCreated(null)}>{t("hide")}</Button>
          </div>
        </div>
      )}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <div className="space-y-1"><Label htmlFor="key-name">{t("name")}</Label><Input id="key-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className="h-9 w-56 text-xs" /></div>
        <div className="space-y-1"><Label htmlFor="key-expiry">{t("expires")}</Label><Input id="key-expiry" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-9 text-xs" /></div>
        <Button type="submit" size="sm" className="h-9 text-xs" disabled={create.isPending || name.trim() === ""}>{t("create")}</Button>
      </form>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={keys.length === 0} emptyLabel={t("empty")} />
      {keys.map((k) => (
        <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
          <div>
            <p className="font-semibold text-slate-900">{k.name} <span className="font-mono font-normal text-slate-500">{k.keyPrefix}…</span></p>
            <p className="text-slate-600">
              {t("created", { date: new Date(k.createdAt).toLocaleDateString() })}
              {k.expiresAt ? ` · ${t("expires_on", { date: new Date(k.expiresAt).toLocaleDateString() })}` : ""}
              {` · ${k.lastUsedAt ? t("last_used", { date: new Date(k.lastUsedAt).toLocaleString() }) : t("never_used")}`}
            </p>
          </div>
          {k.revokedAt ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">{t("revoked")}</span>
          ) : (
            <Button variant="outline" size="sm" className="h-8 text-xs" disabled={revoke.isPending} onClick={() => window.confirm(t("confirm_revoke")) && revoke.mutate(k.id)}>{t("revoke")}</Button>
          )}
        </div>
      ))}
    </div>
  );
}
