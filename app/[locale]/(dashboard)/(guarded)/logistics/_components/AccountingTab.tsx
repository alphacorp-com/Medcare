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
import { money } from "./money";
import { QueryState, useLogisticsError } from "./query-state";

const FORMATS = ["generic", "sage100", "odoo"] as const;
const ACCOUNT_FIELDS = ["supplierAccount", "vatAccount", "expenseMedication", "expenseConsumable", "expenseReagent", "expenseSupply", "expenseDefault", "cashAccount", "bankAccount", "mobileAccount"] as const;
const JOURNAL_FIELDS = ["purchasesJournal", "cashJournal", "bankJournal", "mobileJournal"] as const;
const OPTIONS = { csvSeparator: ["semicolon", "comma", "tab"], csvDecimal: ["comma", "point"], csvDateFormat: ["iso", "dmy", "dmy_compact"] } as const;

type Settings = Record<(typeof ACCOUNT_FIELDS)[number] | (typeof JOURNAL_FIELDS)[number] | keyof typeof OPTIONS, string>;
type ExportRow = { id: string; number: string; format: (typeof FORMATS)[number]; filename: string; invoiceCount: number; paymentCount: number; entryCount: number; totalAmount: number; createdAt: string };

const SETTINGS_KEY = ["logistics", "accounting", "settings"];
const EXPORTS_KEY = ["logistics", "accounting", "exports"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function AccountingTab({ canManage }: { canManage: boolean }) {
  const t = useTranslations("logistics.accounting");
  if (!canManage) return <p className="rounded border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">{t("restricted")}</p>;
  return (
    <div className="space-y-6">
      <ExportSection />
      <SettingsSection />
    </div>
  );
}

function ExportSection() {
  const t = useTranslations("logistics.accounting");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<(typeof FORMATS)[number]>("generic");
  const query = useQuery({ queryKey: EXPORTS_KEY, queryFn: () => apiFetch<{ data: { exports: ExportRow[]; pending: { invoices: number; payments: number } } }>("/api/v1/logistics/accounting/exports"), gcTime: 0 });
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => apiFetch<{ data: { configured: boolean; settings: Settings } }>("/api/v1/logistics/accounting/settings"), gcTime: 0 });
  const run = useMutation({
    mutationFn: () => apiFetch<{ data: ExportRow }>("/api/v1/logistics/accounting/exports", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ format }) }),
    onSuccess: async () => {
      toast.success(t("export_done"));
      await queryClient.invalidateQueries({ queryKey: EXPORTS_KEY });
      // Exported invoices can no longer be cancelled: the invoice list must be read again.
      await queryClient.invalidateQueries({ queryKey: ["logistics", "invoices"] });
    },
    onError: (error) => toast.error(message(error)),
  });
  const data = query.data?.data;
  const waiting = (data?.pending.invoices ?? 0) + (data?.pending.payments ?? 0);
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-slate-900">{t("exports")}</h2>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />
      {data && (
        <>
          <p className="text-xs text-slate-600">{t("pending", { invoices: data.pending.invoices, payments: data.pending.payments })}</p>
          {settings.data && !settings.data.data.configured && <p className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">{t("not_configured")}</p>}
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56 space-y-1">
              <Label htmlFor="export-format">{t("format")}</Label>
              <select id="export-format" value={format} onChange={(e) => setFormat(e.target.value as (typeof FORMATS)[number])} className={selectClass}>
                {FORMATS.map((f) => <option key={f} value={f}>{t(`formats.${f}`)}</option>)}
              </select>
            </div>
            <Button size="sm" className="h-9 text-xs" disabled={run.isPending || waiting === 0 || !settings.data?.data.configured} onClick={() => run.mutate()}>{t("export_button")}</Button>
          </div>
          {data.exports.length === 0 ? (
            <p className="rounded border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">{t("no_export")}</p>
          ) : (
            <div className="space-y-1">
              {data.exports.map((e) => (
                <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs">
                  <span>
                    <span className="font-semibold text-slate-900">{e.number}</span> · {t(`formats.${e.format}`)} · {new Date(e.createdAt).toLocaleString()} · {t("export_counts", { invoices: e.invoiceCount, payments: e.paymentCount, entries: e.entryCount })} · {money(e.totalAmount)}
                  </span>
                  <a className="font-medium text-blue-600 hover:underline" href={`/api/v1/logistics/accounting/exports/${e.id}/file`} download={e.filename}>{t("download")}</a>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SettingsSection() {
  const t = useTranslations("logistics.accounting");
  const query = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => apiFetch<{ data: { configured: boolean; settings: Settings } }>("/api/v1/logistics/accounting/settings"), gcTime: 0 });
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-slate-900">{t("settings")}</h2>
      <p className="text-xs text-slate-500">{t("settings_help")}</p>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />
      {query.data && <SettingsForm initial={query.data.data.settings} configured={query.data.data.configured} />}
    </section>
  );
}

function SettingsForm({ initial, configured }: { initial: Settings; configured: boolean }) {
  const t = useTranslations("logistics.accounting");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Settings>(initial);
  const set = (field: keyof Settings) => (value: string) => setForm((f) => ({ ...f, [field]: value }));
  const save = useMutation({
    mutationFn: () => apiFetch("/api/v1/logistics/accounting/settings", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(form) }),
    onSuccess: async () => {
      toast.success(t("saved"));
      await queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
    onError: (error) => toast.error(message(error)),
  });
  const input = (field: (typeof ACCOUNT_FIELDS)[number] | (typeof JOURNAL_FIELDS)[number], max: number) => (
    <div key={field} className="space-y-1">
      <Label htmlFor={`acc-${field}`}>{t(`fields.${field}`)}</Label>
      <Input id={`acc-${field}`} value={form[field]} maxLength={max} onChange={(e) => set(field)(e.target.value)} className="h-9 text-xs" />
    </div>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{ACCOUNT_FIELDS.map((f) => input(f, 20))}</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{JOURNAL_FIELDS.map((f) => input(f, 10))}</div>
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]).map((field) => (
          <div key={field} className="space-y-1">
            <Label htmlFor={`acc-${field}`}>{t(`fields.${field}`)}</Label>
            <select id={`acc-${field}`} value={form[field]} onChange={(e) => set(field)(e.target.value)} className={selectClass}>
              {OPTIONS[field].map((o) => <option key={o} value={o}>{t(`options.${field}.${o}`)}</option>)}
            </select>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{t("conventions_help")}</p>
      <Button type="submit" size="sm" className="h-9 text-xs" disabled={save.isPending}>{configured ? t("save") : t("confirm")}</Button>
    </form>
  );
}
