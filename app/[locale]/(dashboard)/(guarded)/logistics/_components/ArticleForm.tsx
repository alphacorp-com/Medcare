"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { useLogisticsError } from "./query-state";

export const ARTICLE_TYPES = ["medication", "consumable", "reagent", "supply"] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

export type Article = {
  id: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
  articleType: ArticleType | null;
  unit: string | null;
  stock: number;
  threshold: number;
  storageLocationId: string | null;
  supplierId: string | null;
};

type Option = { id: string; code: string; name: string; isActive: boolean };

export const ARTICLES_KEY = ["logistics", "articles"];

const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

// Creation (article null) or edition of an article's logistics settings.
export function ArticleForm({ article, depots, suppliers, onDone }: { article: Article | null; depots: Option[]; suppliers: Option[]; onDone: () => void }) {
  const t = useTranslations("logistics.articles");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: article?.name ?? "",
    manufacturer: article?.manufacturer ?? "",
    category: article?.category ?? "",
    articleType: article?.articleType ?? "",
    unit: article?.unit ?? "",
    threshold: String(article?.threshold ?? 0),
    storageLocationId: article?.storageLocationId ?? "",
    supplierId: article?.supplierId ?? "",
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  const save = useMutation({
    mutationFn: () =>
      apiFetch(article ? `/api/v1/logistics/articles/${article.id}` : "/api/v1/logistics/articles", {
        method: article ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ARTICLES_KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });

  const field = (key: "name" | "manufacturer" | "category" | "unit" | "threshold", maxLength?: number) => (
    <div className="space-y-1">
      <Label htmlFor={`article-${key}`}>{t(key)}</Label>
      <Input id={`article-${key}`} type={key === "threshold" ? "number" : "text"} min={0} maxLength={maxLength} value={form[key]} onChange={set(key)} className="h-9 text-xs" />
    </div>
  );

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{article ? t("edit_title") : t("new")}</DialogTitle></DialogHeader>
      {field("name", 255)}
      <div className="space-y-1">
        <Label htmlFor="article-type">{t("type")}</Label>
        <select id="article-type" value={form.articleType} onChange={set("articleType")} className={selectClass}>
          <option value="">{t("type_none")}</option>
          {ARTICLE_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
        </select>
      </div>
      {field("category", 100)}
      {field("manufacturer", 255)}
      <div className="grid grid-cols-2 gap-2">
        {field("unit", 50)}
        {field("threshold")}
      </div>
      <div className="space-y-1">
        <Label htmlFor="article-depot">{t("depot")}</Label>
        <select id="article-depot" value={form.storageLocationId} onChange={set("storageLocationId")} className={selectClass}>
          <option value="">{t("depot_default")}</option>
          {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="article-supplier">{t("supplier")}</Label>
        <select id="article-supplier" value={form.supplierId} onChange={set("supplierId")} className={selectClass}>
          <option value="">—</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <Button type="submit" size="sm" disabled={save.isPending || !form.name.trim()} className="h-8 bg-blue-600 text-xs hover:bg-blue-700">{t("save")}</Button>
    </form>
  );
}

// Depots and suppliers of the facility, for the article form and the stock sheets.
export function useStockReferences() {
  const depots = useQuery({ queryKey: ["stock", "locations"], queryFn: () => apiFetch<Option[]>("/api/v1/settings/storage-locations") });
  const suppliers = useQuery({ queryKey: ["stock", "suppliers"], queryFn: () => apiFetch<Option[]>("/api/v1/settings/suppliers") });
  return { depots: (depots.data ?? []).filter((d) => d.isActive), suppliers: (suppliers.data ?? []).filter((s) => s.isActive) };
}
