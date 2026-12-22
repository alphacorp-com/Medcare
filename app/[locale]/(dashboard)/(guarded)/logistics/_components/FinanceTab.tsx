"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { apiFetch } from "@/lib/api-client";
import { money } from "./money";
import { QueryState } from "./query-state";

type Bucket = "not_due" | "d0_30" | "d31_60" | "d61_plus";
type Payables = {
  outstanding: number;
  buckets: Record<Bucket, number>;
  suppliers: { supplierId: string; name: string; outstanding: number; invoices: { id: string; number: string; supplierRef: string; dueDate: string | null; outstanding: number; bucket: Bucket }[] }[];
};
type Valuation = { totalValue: number; uncosted: number; items: { id: string; name: string; unit: string | null; stock: number; averageCost: number | null; value: number | null }[] };

const BUCKETS: Bucket[] = ["not_due", "d0_30", "d31_60", "d61_plus"];

export function FinanceTab() {
  const t = useTranslations("logistics.finance");
  const payables = useQuery({ queryKey: ["logistics", "payables"], queryFn: () => apiFetch<{ data: Payables }>("/api/v1/logistics/payables"), gcTime: 0 });
  const valuation = useQuery({ queryKey: ["logistics", "valuation"], queryFn: () => apiFetch<{ data: Valuation }>("/api/v1/logistics/valuation"), gcTime: 0 });
  const debts = payables.data?.data;
  const value = valuation.data?.data;
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">{t("payables")}</h2>
        <QueryState isLoading={payables.isLoading} error={payables.error} isEmpty={debts?.suppliers.length === 0} emptyLabel={t("no_debt")} />
        {debts && debts.suppliers.length > 0 && (
          <>
            <p className="text-sm font-medium text-slate-900">{t("total_due", { amount: money(debts.outstanding) })}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BUCKETS.map((b) => (
                <div key={b} className={`rounded-lg border p-2 ${b === "not_due" ? "border-slate-200" : "border-amber-200 bg-amber-50"}`}>
                  <p className="text-xs text-slate-500">{t(`buckets.${b}`)}</p>
                  <p className="text-sm font-semibold">{money(debts.buckets[b])}</p>
                </div>
              ))}
            </div>
            {debts.suppliers.map((s) => (
              <div key={s.supplierId} className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold text-slate-900">{s.name} · {money(s.outstanding)}</p>
                {s.invoices.map((i) => (
                  <p key={i.id} className="text-xs text-slate-600">
                    {i.number} · {i.supplierRef} · {money(i.outstanding)}{i.dueDate ? ` · ${t("due_on", { date: new Date(i.dueDate).toLocaleDateString() })}` : ""}{i.bucket !== "not_due" ? ` · ${t(`buckets.${i.bucket}`)}` : ""}
                  </p>
                ))}
              </div>
            ))}
          </>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">{t("valuation")}</h2>
        <QueryState isLoading={valuation.isLoading} error={valuation.error} isEmpty={value?.items.length === 0} emptyLabel={t("valuation_empty")} />
        {value && value.items.length > 0 && (
          <>
            <p className="text-sm font-medium text-slate-900">{t("total_value", { amount: money(value.totalValue) })}</p>
            {value.uncosted > 0 && <p className="text-xs text-amber-700">{t("uncosted", { count: value.uncosted })}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500"><th className="py-1 pr-2">{t("article")}</th><th className="pr-2 text-right">{t("stock")}</th><th className="pr-2 text-right">{t("average_cost")}</th><th className="text-right">{t("value")}</th></tr>
                </thead>
                <tbody>
                  {value.items.map((i) => (
                    <tr key={i.id} className="border-b border-slate-100">
                      <td className="py-1 pr-2 font-medium text-slate-900">{i.name}</td>
                      <td className="pr-2 text-right">{i.stock}{i.unit ? ` ${i.unit}` : ""}</td>
                      <td className="pr-2 text-right">{i.averageCost === null ? t("no_cost") : money(i.averageCost)}</td>
                      <td className="text-right">{i.value === null ? t("no_cost") : money(i.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
