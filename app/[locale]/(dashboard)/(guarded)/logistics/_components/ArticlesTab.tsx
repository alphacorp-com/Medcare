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
import type { InventoryRow } from "../../pharmacy/types";
import { LossSheet, ReceiptSheet, StockDetailSheet, StockSheetsContext, TransferSheet } from "../../pharmacy/_components/StockSheets";
import { ARTICLES_KEY, ARTICLE_TYPES, ArticleForm, useStockReferences, type Article } from "./ArticleForm";
import { QueryState, useLogisticsError } from "./query-state";
import { ArticleBarcodes } from "./ArticleBarcodes";
import { ReaderTest, ScanField, useScanHandler } from "./scanner";

type Packaging = { id: string; name: string; unitsPerPackage: number; isActive: boolean };

const JSON_HEADERS = { "Content-Type": "application/json" };

type Movement = "receipt" | "transfer" | "loss" | "history";

export function ArticlesTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.articles");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [packagingsOf, setPackagingsOf] = useState<Article | null>(null);
  const [barcodesOf, setBarcodesOf] = useState<Article | null>(null);
  const [readerTest, setReaderTest] = useState(false);
  // A scan finds the article: the list is narrowed to its name.
  const finder = useScanHandler({ onMatch: (match) => { setSearch(match.item.name); setPage(1); } });
  // undefined: form closed; null: new article.
  const [edited, setEdited] = useState<Article | null | undefined>(undefined);
  const [movement, setMovement] = useState<{ kind: Movement; article: Article } | null>(null);
  const { depots, suppliers } = useStockReferences();
  const debounced = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: [...ARTICLES_KEY, { debounced, type, page, pageSize }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), search: debounced, ...(type ? { type } : {}) });
      return apiFetch<{ data: Article[]; total: number; centralDepotId: string | null }>(`/api/v1/logistics/articles?${params}`);
    },
    placeholderData: keepPreviousData,
  });
  const articles = query.data?.data ?? [];

  const centralDepotId = query.data?.centralDepotId ?? null;
  // The shared stock sheets treat this depot as the default one: here, the central store.
  const sheetItem = (kind: Movement): InventoryRow | null =>
    movement?.kind === kind
      ? ({ ...movement.article, storageLocationId: centralDepotId ?? movement.article.storageLocationId } as unknown as InventoryRow)
      : null;
  const close = () => setMovement(null);
  const action = (label: string, onClick: () => void) => (
    <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onClick}>{label}</Button>
  );

  return (
    <StockSheetsContext.Provider
      value={{ articlesUrl: "/api/v1/logistics/articles", queryKey: ARTICLES_KEY, defaultDepot: { option: t("default_depot_option"), badge: t("default_depot_badge") } }}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="h-9 max-w-sm text-xs" />
          <select aria-label={t("type_filter")} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="flex h-9 rounded-md border border-slate-200 bg-white px-2 text-xs">
            <option value="">{t("type_all")}</option>
            {ARTICLE_TYPES.map((value) => <option key={value} value={value}>{t(`types.${value}`)}</option>)}
            <option value="none">{t("type_none")}</option>
          </select>
          {canCreate && <Button size="sm" className="h-8 bg-blue-600 text-xs hover:bg-blue-700" onClick={() => setEdited(null)}>{t("new")}</Button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full max-w-sm"><ScanField onScan={finder.handle} /></div>
          <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setReaderTest(true)}>{t("reader_test")}</Button>
          {finder.dialog}
        </div>
        <QueryState isLoading={query.isLoading} error={query.error} isEmpty={articles.length === 0} emptyLabel={t("empty")} />
        {articles.map((article) => (
          <div key={article.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">{article.name}</p>
              <p className="text-xs text-slate-500">
                {t("in_stock", { stock: article.stock, unit: article.unit || t("unit_fallback") })}
                {article.articleType ? ` · ${t(`types.${article.articleType}`)}` : ""}
                {article.category ? ` · ${article.category}` : ""}
                {article.stock <= article.threshold && <span className="ml-2 font-semibold text-amber-700">{t("low")}</span>}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {canUpdate && action(t("receipt"), () => setMovement({ kind: "receipt", article }))}
              {canUpdate && action(t("transfer"), () => setMovement({ kind: "transfer", article }))}
              {canUpdate && action(t("loss"), () => setMovement({ kind: "loss", article }))}
              {canUpdate && action(t("history"), () => setMovement({ kind: "history", article }))}
              {action(t("packagings"), () => setPackagingsOf(article))}
              {action(t("barcodes"), () => setBarcodesOf(article))}
              {canUpdate && action(t("edit"), () => setEdited(article))}
            </div>
          </div>
        ))}
        <PaginationBar page={page} pageSize={pageSize} total={query.data?.total ?? 0} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />

        <Dialog open={edited !== undefined} onOpenChange={(open) => { if (!open) setEdited(undefined); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
            {edited !== undefined && <ArticleForm article={edited} depots={depots} suppliers={suppliers} onDone={() => setEdited(undefined)} />}
          </DialogContent>
        </Dialog>
        <Dialog open={Boolean(packagingsOf)} onOpenChange={(open) => { if (!open) setPackagingsOf(null); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
            {packagingsOf && <ArticlePackagings article={packagingsOf} canCreate={canCreate} canUpdate={canUpdate} />}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(barcodesOf)} onOpenChange={(open) => { if (!open) setBarcodesOf(null); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm">
            {barcodesOf && <ArticleBarcodes article={barcodesOf} canUpdate={canUpdate} />}
          </DialogContent>
        </Dialog>
        <Dialog open={readerTest} onOpenChange={setReaderTest}>
          <DialogContent className="sm:max-w-md">{readerTest && <ReaderTest />}</DialogContent>
        </Dialog>

        <ReceiptSheet item={sheetItem("receipt")} suppliers={suppliers} locations={depots} onOpenChange={close} />
        <TransferSheet item={sheetItem("transfer")} locations={depots} onOpenChange={close} />
        <LossSheet item={sheetItem("loss")} onOpenChange={close} />
        <StockDetailSheet item={sheetItem("history")} onOpenChange={close} />
      </div>
    </StockSheetsContext.Provider>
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
