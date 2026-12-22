"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { useArticleOptions } from "./ArticleLines";
import { JSON_HEADERS, useDepots } from "./depots";
import { QueryState, useLogisticsError } from "./query-state";

type Line = { id: string; quantity: number; item: { id: string; name: string; unit: string | null }; location: { id: string; name: string } };
type Exam = { id: string; code: string; nameFr: string; recipeLines: Line[] };
type Shortfall = { id: string; quantity: number; createdAt: string; exam: string; item: { name: string; unit: string | null }; location: { name: string } };
type Draft = { itemId: string; locationId: string; quantity: string };

const KEY = ["logistics", "recipes"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function RecipesTab({ canUpdate }: { canUpdate: boolean }) {
  const t = useTranslations("logistics.recipes");
  const [editing, setEditing] = useState<Exam | null>(null);
  const recipes = useQuery({ queryKey: KEY, queryFn: () => apiFetch<{ data: Exam[] }>("/api/v1/logistics/recipes") });
  const shortfalls = useQuery({ queryKey: [...KEY, "shortfalls"], queryFn: () => apiFetch<{ data: Shortfall[] }>("/api/v1/logistics/recipes/shortfalls"), gcTime: 0 });
  const exams = recipes.data?.data ?? [];
  const missing = shortfalls.data?.data ?? [];
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-xs text-slate-500">{t("help")}</p>
        <QueryState isLoading={recipes.isLoading} error={recipes.error} isEmpty={exams.length === 0} emptyLabel={t("empty")} />
        {exams.map((exam) => (
          <div key={exam.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
            <div>
              <p className="text-sm font-semibold text-slate-900">{exam.nameFr} <span className="font-normal text-slate-500">· {exam.code}</span></p>
              {exam.recipeLines.length === 0 ? (
                <p className="text-slate-500">{t("no_recipe")}</p>
              ) : (
                exam.recipeLines.map((l) => <p key={l.id} className="text-slate-600">{l.quantity}{l.item.unit ? ` ${l.item.unit}` : ""} · {l.item.name} · {l.location.name}</p>)
              )}
            </div>
            {canUpdate && <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setEditing(exam)}>{t("edit")}</Button>}
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">{t("shortfalls")}</h2>
        <p className="text-xs text-slate-500">{t("shortfalls_help")}</p>
        <QueryState isLoading={shortfalls.isLoading} error={shortfalls.error} isEmpty={missing.length === 0} emptyLabel={t("no_shortfall")} />
        {missing.map((s) => (
          <p key={s.id} className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            {new Date(s.createdAt).toLocaleString()} · {s.exam} · {s.quantity}{s.item.unit ? ` ${s.item.unit}` : ""} {s.item.name} · {s.location.name}
          </p>
        ))}
      </section>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.nameFr}</DialogTitle></DialogHeader>
          {editing && <RecipeForm exam={editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RecipeForm({ exam, onDone }: { exam: Exam; onDone: () => void }) {
  const t = useTranslations("logistics.recipes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const articles = useArticleOptions();
  // A consumption comes out of a depot that keeps its stock: the untracked ones are left out.
  const depots = useDepots().filter((d) => d.isTracked);
  const [lines, setLines] = useState<Draft[]>(exam.recipeLines.map((l) => ({ itemId: l.item.id, locationId: l.location.id, quantity: String(l.quantity) })));
  const patch = (index: number, change: Partial<Draft>) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...change } : l)));
  const save = useMutation({
    mutationFn: () => apiFetch(`/api/v1/logistics/recipes/${exam.id}`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ lines: lines.map((l) => ({ ...l, quantity: Number(l.quantity) })) }) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {lines.map((line, index) => (
        <div key={index} className="space-y-1.5 rounded-lg border border-slate-200 p-2">
          <div className="flex gap-2">
            <select aria-label={t("article")} className={selectClass} value={line.itemId} onChange={(e) => patch(index, { itemId: e.target.value })}>
              <option value="">{t("article")}</option>
              {articles.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t("remove")} onClick={() => setLines((all) => all.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label={t("depot")} className={selectClass} value={line.locationId} onChange={(e) => patch(index, { locationId: e.target.value })}>
              <option value="">{t("depot")}</option>
              {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <Input aria-label={t("quantity")} placeholder={t("quantity")} inputMode="numeric" value={line.quantity} onChange={(e) => patch(index, { quantity: e.target.value })} />
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="h-9 text-xs" onClick={() => setLines((all) => [...all, { itemId: "", locationId: depots[0]?.id ?? "", quantity: "1" }])}>{t("add_line")}</Button>
        <Button type="submit" size="sm" className="h-9 text-xs" disabled={save.isPending}>{t("save")}</Button>
      </div>
    </form>
  );
}
