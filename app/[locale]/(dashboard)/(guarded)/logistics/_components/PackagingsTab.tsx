"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { apiFetch } from "@/lib/api-client";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { QueryState, useLogisticsError } from "./query-state";

type Article = { id: string; name: string; unit: string | null; category: string | null };
type Packaging = { id: string; name: string; unitsPerPackage: number; isActive: boolean };

const JSON_HEADERS = { "Content-Type": "application/json" };

export function PackagingsTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.packagings");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<Article | null>(null);
  const debounced = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: ["logistics", "articles", { debounced, page, pageSize }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), search: debounced });
      return apiFetch<{ data: Article[]; total: number }>(`/api/v1/logistics/articles?${params}`);
    },
    placeholderData: keepPreviousData,
  });
  const articles = query.data?.data ?? [];

  return (
    <div className="space-y-2">
      <Input aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="h-9 max-w-sm text-xs" />
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={articles.length === 0} emptyLabel={t("no_articles")} />
      {articles.map((article) => (
        <div key={article.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">{article.name}</p>
            <p className="text-xs text-slate-500">{[article.category, article.unit].filter(Boolean).join(" · ")}</p>
          </div>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setSelected(article)}>{t("manage")}</Button>
        </div>
      ))}
      <PaginationBar page={page} pageSize={pageSize} total={query.data?.total ?? 0} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
          {selected && <ArticlePackagings article={selected} canCreate={canCreate} canUpdate={canUpdate} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ArticlePackagings({ article, canCreate, canUpdate }: { article: Article; canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.packagings");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [units, setUnits] = useState("");
  const url = `/api/v1/logistics/articles/${article.id}/packagings`;
  const key = ["logistics", "packagings", article.id];
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<{ data: Packaging[] }>(url) });
  const packagings = query.data?.data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: () => apiFetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name, unitsPerPackage: units }) }),
    onSuccess: () => { setName(""); setUnits(""); return refresh(); },
    onError: (error) => toast.error(message(error)),
  });
  const toggle = useMutation({
    mutationFn: (p: Packaging) => apiFetch(`${url}/${p.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ isActive: !p.isActive }) }),
    onSuccess: refresh,
    onError: (error) => toast.error(message(error)),
  });
  const unit = article.unit || t("unit");

  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{t("title", { article: article.name })}</DialogTitle></DialogHeader>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={packagings.length === 0} emptyLabel={t("empty")} />
      {packagings.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2 text-xs">
          <span className={p.isActive ? "text-slate-900" : "text-slate-400 line-through"}>{p.name} = {p.unitsPerPackage} {unit}</span>
          {canUpdate && (
            <Button variant="outline" size="sm" className="h-7 text-xs" disabled={toggle.isPending} onClick={() => toggle.mutate(p)}>
              {p.isActive ? t("deactivate") : t("reactivate")}
            </Button>
          )}
        </div>
      ))}
      {canCreate && (
        <form className="space-y-2 border-t border-slate-100 pt-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="space-y-1"><Label htmlFor="packaging-name">{t("name")}</Label><Input id="packaging-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t("name_placeholder")} className="h-9 text-xs" /></div>
          <div className="space-y-1"><Label htmlFor="packaging-units">{t("units", { unit })}</Label><Input id="packaging-units" type="number" min={2} step={1} value={units} onChange={(e) => setUnits(e.target.value)} className="h-9 text-xs" /></div>
          <Button type="submit" size="sm" disabled={create.isPending || !name.trim() || !units} className="h-8 bg-blue-600 text-xs hover:bg-blue-700">{t("add")}</Button>
        </form>
      )}
    </div>
  );
}
