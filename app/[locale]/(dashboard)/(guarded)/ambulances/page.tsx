"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { toast } from "sonner";
import { Ambulance as AmbulanceIcon, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { ApiError, apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store/useAppStore";
import { AMBULANCE_STATUSES, TRIP_PURPOSES, type AmbulanceStatus, type TripPurpose } from "@/lib/transport/ambulance";
import { cn } from "@/lib/utils";

// Ambulances and their trips (docs/adr/0013), Admissions module. Every rule is enforced by
// the server; this screen only keeps obviously impossible actions out of reach.

type AmbulanceRow = {
  id: string;
  plate: string;
  label: string;
  status: AmbulanceStatus;
  openTrip: { id: string; destination: string; departedAt: string } | null;
  statusChanges: { id: string; status: AmbulanceStatus; note: string | null; changedAt: string }[];
};
type TripRow = {
  id: string;
  purpose: TripPurpose;
  origin: string;
  destination: string;
  driverName: string;
  attendantName: string | null;
  departedAt: string;
  odometerStart: number;
  returnedAt: string | null;
  odometerEnd: number | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  ambulance: { plate: string; label: string };
  referral: { id: string; facilityName: string; stay: { id: string; stayNumber: string; patient: { firstName: string; lastName: string } } } | null;
};
type ReferralOption = { id: string; facilityName: string; referredAt: string; transportMode: string | null; stay: { stayNumber: string; patient: { firstName: string; lastName: string } }; trips: { id: string }[] };

const ERRORS = new Set([
  "invalid_plate", "invalid_label", "plate_taken", "invalid_status", "same_status", "note_required", "invalid_ambulance", "ambulance_unavailable", "ambulance_on_trip",
  "invalid_referral", "invalid_origin", "invalid_destination", "driver_required", "invalid_odometer", "odometer_decreased", "return_before_departure", "future_date",
  "invalid_date", "trip_closed", "already_cancelled", "reason_required",
]);
const STATUS_STYLE: Record<AmbulanceStatus, string> = {
  in_service: "bg-emerald-50 text-emerald-700",
  broken: "bg-red-50 text-red-700",
  maintenance: "bg-amber-50 text-amber-800",
  retired: "bg-slate-100 text-slate-500",
};
const dateTime = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm");
type DialogState = { kind: "add" } | { kind: "status"; ambulance: AmbulanceRow } | { kind: "depart" } | { kind: "return"; trip: TripRow } | { kind: "cancel"; trip: TripRow } | null;

export default function AmbulancesPage() {
  const t = useTranslations("transport");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const hasPermission = useAppStore((state) => state.hasPermission);
  const isAdmin = useAppStore((state) => state.currentUser?.isSystemAdmin === true);
  const canCreate = hasPermission("MODULE_CORE_PATIENT", "create");
  const canUpdate = hasPermission("MODULE_CORE_PATIENT", "update");
  const ambulances = useQuery({ queryKey: ["ambulances"], queryFn: () => apiFetch<{ data: AmbulanceRow[] }>("/api/v1/ambulances") });
  const trips = useQuery({ queryKey: ["ambulance-trips"], queryFn: () => apiFetch<{ data: TripRow[] }>("/api/v1/ambulances/trips") });
  const [dialog, setDialog] = useState<DialogState>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const referrals = useQuery({
    queryKey: ["referrals", "outgoing"],
    queryFn: () => apiFetch<{ data: ReferralOption[] }>("/api/v1/referrals?direction=outgoing"),
    enabled: dialog?.kind === "depart",
  });

  const fleet = ambulances.data?.data ?? [];
  const available = fleet.filter((ambulance) => ambulance.status === "in_service" && !ambulance.openTrip);
  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const open = (next: DialogState, initial: Record<string, string> = {}) => {
    setForm(initial);
    setDialog(next);
  };

  const submit = async (url: string, method: string, body: unknown, done: string) => {
    setSaving(true);
    try {
      await apiFetch(url, jsonInit(method, body));
      toast.success(done);
      setDialog(null);
      queryClient.invalidateQueries({ queryKey: ["ambulances"] });
      queryClient.invalidateQueries({ queryKey: ["ambulance-trips"] });
    } catch (error) {
      const code = error instanceof ApiError ? error.message : "";
      toast.error(ERRORS.has(code) ? t(`errors.${code}`) : t("errors.generic"));
    } finally {
      setSaving(false);
    }
  };
  const save = () => {
    if (!dialog) return;
    if (dialog.kind === "add") return submit("/api/v1/ambulances", "POST", { plate: form.plate, label: form.label }, t("ambulance_added"));
    if (dialog.kind === "status") return submit(`/api/v1/ambulances/${dialog.ambulance.id}`, "PATCH", { status: form.status, note: form.note }, t("status_changed"));
    if (dialog.kind === "depart") {
      return submit("/api/v1/ambulances/trips", "POST", {
        ambulanceId: form.ambulanceId, purpose: form.purpose, referralId: form.purpose === "patient_referral" ? form.referralId || undefined : undefined,
        origin: form.origin, destination: form.destination, driverName: form.driverName, attendantName: form.attendantName, odometerStart: form.odometerStart, notes: form.notes,
      }, t("trip_started"));
    }
    if (dialog.kind === "return") return submit(`/api/v1/ambulances/trips/${dialog.trip.id}`, "PATCH", { action: "return", odometerEnd: form.odometerEnd }, t("trip_returned"));
    return submit(`/api/v1/ambulances/trips/${dialog.trip.id}`, "PATCH", { action: "cancel", reason: form.reason }, t("trip_cancelled"));
  };
  const pickReferral = (id: string) => {
    const referral = referrals.data?.data.find((option) => option.id === id);
    setForm((prev) => ({ ...prev, referralId: id, destination: referral ? referral.facilityName : prev.destination }));
  };

  const loading = ambulances.isLoading || trips.isLoading;
  const failed = ambulances.isError || trips.isError;
  const title = dialog ? t(`dialog_${dialog.kind}`) : "";

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900"><AmbulanceIcon className="h-5 w-5 text-slate-500" aria-hidden />{t("page_title")}</h1>
          <p className="text-xs text-slate-500">{t("page_subtitle")}</p>
        </div>
        <div className="flex gap-2">
          {isAdmin && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => open({ kind: "add" })}><Plus className="h-3.5 w-3.5" aria-hidden />{t("add_ambulance")}</Button>}
          {canCreate && <Button size="sm" className="gap-1.5" disabled={available.length === 0} onClick={() => open({ kind: "depart" }, { purpose: "patient_referral", ambulanceId: available[0]?.id ?? "" })}>{t("new_trip")}</Button>}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label={tc("loading")} /></div>
      ) : failed ? (
        <p className="py-10 text-center text-xs text-red-600">{t("errors.generic")}</p>
      ) : (
        <>
          <section aria-label={t("fleet_title")}>
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">{t("fleet_title")}</h2>
            {fleet.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white py-8 text-center text-xs text-slate-500">{isAdmin ? t("fleet_empty_admin") : t("fleet_empty")}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {fleet.map((ambulance) => (
                  <li key={ambulance.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{ambulance.label}</div>
                        <div className="font-mono text-[11px] text-slate-500">{ambulance.plate}</div>
                      </div>
                      <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", STATUS_STYLE[ambulance.status])}>{t(`status_${ambulance.status}`)}</span>
                    </div>
                    {ambulance.openTrip && <p className="mt-2 rounded-md bg-blue-50 px-2 py-1 text-blue-800">{t("on_trip", { destination: ambulance.openTrip.destination, at: dateTime(ambulance.openTrip.departedAt) })}</p>}
                    {ambulance.statusChanges[0]?.note && ambulance.status !== "in_service" && <p className="mt-2 text-slate-600">{ambulance.statusChanges[0].note}</p>}
                    <p className="mt-2 text-[11px] text-slate-500">{t("since", { at: ambulance.statusChanges[0] ? dateTime(ambulance.statusChanges[0].changedAt) : "—" })}</p>
                    {canUpdate && <button type="button" className="mt-2 text-[11px] font-semibold text-blue-700 hover:underline" onClick={() => open({ kind: "status", ambulance }, { status: ambulance.status === "in_service" ? "broken" : "in_service" })}>{t("change_status")}</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label={t("trips_title")}>
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">{t("trips_title")}</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">{t("col_departure")}</th><th className="px-3 py-2">{t("col_ambulance")}</th><th className="px-3 py-2">{t("col_route")}</th>
                    <th className="px-3 py-2">{t("col_purpose")}</th><th className="px-3 py-2">{t("col_crew")}</th><th className="px-3 py-2">{t("col_return")}</th><th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {(trips.data?.data ?? []).length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center italic text-slate-400">{t("trips_empty")}</td></tr>}
                  {(trips.data?.data ?? []).map((trip) => {
                    const openTrip = !trip.returnedAt && !trip.cancelledAt;
                    return (
                      <tr key={trip.id} className={cn("border-b border-slate-100 last:border-0", trip.cancelledAt && "bg-slate-50 text-slate-400")}>
                        <td className={cn("px-3 py-2 whitespace-nowrap", trip.cancelledAt && "line-through")}>{dateTime(trip.departedAt)}</td>
                        <td className="px-3 py-2">{trip.ambulance.label}<div className="font-mono text-[10px] text-slate-500">{trip.ambulance.plate}</div></td>
                        <td className={cn("px-3 py-2", trip.cancelledAt && "line-through")}>{trip.origin} → {trip.destination}</td>
                        <td className="px-3 py-2">
                          {t(`purpose_${trip.purpose}`)}
                          {trip.referral && <div><Link href={`/stays/${trip.referral.stay.id}`} className="text-[11px] text-blue-700 hover:underline">{trip.referral.stay.patient.lastName} {trip.referral.stay.patient.firstName} · {trip.referral.stay.stayNumber}</Link></div>}
                        </td>
                        <td className="px-3 py-2">{trip.driverName}{trip.attendantName && <div className="text-[11px] text-slate-500">{trip.attendantName}</div>}</td>
                        <td className="px-3 py-2">
                          {trip.cancelledAt ? <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">{t("cancelled", { reason: trip.cancelReason ?? "" })}</span>
                            : trip.returnedAt && trip.odometerEnd !== null ? <>{dateTime(trip.returnedAt)}<div className="text-[11px] text-slate-500">{t("distance", { km: trip.odometerEnd - trip.odometerStart })}</div></>
                            : <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">{t("in_progress")}</span>}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {openTrip && canCreate && <button type="button" className="text-[11px] font-semibold text-blue-700 hover:underline" onClick={() => open({ kind: "return", trip }, { odometerEnd: "" })}>{t("record_return")}</button>}
                          {!trip.cancelledAt && canUpdate && <button type="button" className="ml-3 text-[11px] font-semibold text-red-600 hover:underline" onClick={() => open({ kind: "cancel", trip })}>{tc("cancel")}</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {dialog && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setDialog(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
            <div className="space-y-3 text-xs">
              {dialog.kind === "add" && (
                <>
                  <Field label={t("plate")}><Input value={form.plate ?? ""} maxLength={20} onChange={(e) => set("plate", e.target.value)} className="h-8 text-xs" /></Field>
                  <Field label={t("label")}><Input value={form.label ?? ""} maxLength={100} placeholder={t("label_placeholder")} onChange={(e) => set("label", e.target.value)} className="h-8 text-xs" /></Field>
                </>
              )}
              {dialog.kind === "status" && (
                <>
                  <p className="text-slate-500">{dialog.ambulance.label} · {dialog.ambulance.plate}</p>
                  <Field label={t("new_status")}>
                    <select value={form.status ?? ""} onChange={(e) => set("status", e.target.value)} className={selectClass}>
                      {AMBULANCE_STATUSES.filter((status) => status !== dialog.ambulance.status).map((status) => <option key={status} value={status}>{t(`status_${status}`)}</option>)}
                    </select>
                  </Field>
                  <Field label={form.status === "in_service" ? t("note_optional") : t("note_required")}><Input value={form.note ?? ""} maxLength={255} onChange={(e) => set("note", e.target.value)} className="h-8 text-xs" /></Field>
                  <p className="text-[11px] text-slate-500">{t("status_hint")}</p>
                </>
              )}
              {dialog.kind === "depart" && (
                <>
                  <Field label={t("col_ambulance")}>
                    <select value={form.ambulanceId ?? ""} onChange={(e) => set("ambulanceId", e.target.value)} className={selectClass}>
                      {available.map((ambulance) => <option key={ambulance.id} value={ambulance.id}>{ambulance.label} · {ambulance.plate}</option>)}
                    </select>
                  </Field>
                  <Field label={t("col_purpose")}>
                    <select value={form.purpose ?? ""} onChange={(e) => set("purpose", e.target.value)} className={selectClass}>
                      {TRIP_PURPOSES.map((purpose) => <option key={purpose} value={purpose}>{t(`purpose_${purpose}`)}</option>)}
                    </select>
                  </Field>
                  {form.purpose === "patient_referral" && (
                    <Field label={t("linked_referral")}>
                      <select value={form.referralId ?? ""} onChange={(e) => pickReferral(e.target.value)} className={selectClass}>
                        <option value="">{t("no_referral")}</option>
                        {(referrals.data?.data ?? []).filter((option) => option.trips.length === 0).map((option) => (
                          <option key={option.id} value={option.id}>{option.stay.patient.lastName} {option.stay.patient.firstName} · {option.stay.stayNumber} → {option.facilityName}</option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t("origin")}><Input value={form.origin ?? ""} maxLength={150} onChange={(e) => set("origin", e.target.value)} className="h-8 text-xs" /></Field>
                    <Field label={t("destination")}><Input value={form.destination ?? ""} maxLength={150} onChange={(e) => set("destination", e.target.value)} className="h-8 text-xs" /></Field>
                    <Field label={t("driver")}><Input value={form.driverName ?? ""} maxLength={120} onChange={(e) => set("driverName", e.target.value)} className="h-8 text-xs" /></Field>
                    <Field label={t("attendant")}><Input value={form.attendantName ?? ""} maxLength={120} onChange={(e) => set("attendantName", e.target.value)} className="h-8 text-xs" /></Field>
                  </div>
                  <Field label={t("odometer_start")}><Input type="number" min={0} step={1} inputMode="numeric" value={form.odometerStart ?? ""} onChange={(e) => set("odometerStart", e.target.value)} className="h-8 text-xs" /></Field>
                  <Field label={t("notes")}><Input value={form.notes ?? ""} maxLength={500} onChange={(e) => set("notes", e.target.value)} className="h-8 text-xs" /></Field>
                </>
              )}
              {dialog.kind === "return" && (
                <>
                  <p className="text-slate-500">{dialog.trip.ambulance.label} · {dialog.trip.origin} → {dialog.trip.destination}</p>
                  <Field label={t("odometer_end", { start: dialog.trip.odometerStart })}><Input type="number" min={dialog.trip.odometerStart} step={1} inputMode="numeric" value={form.odometerEnd ?? ""} onChange={(e) => set("odometerEnd", e.target.value)} className="h-8 text-xs" /></Field>
                </>
              )}
              {dialog.kind === "cancel" && (
                <>
                  <p className="text-slate-500">{t("cancel_hint")}</p>
                  <Field label={t("cancel_reason")}><Input value={form.reason ?? ""} maxLength={255} onChange={(e) => set("reason", e.target.value)} className="h-8 text-xs" /></Field>
                </>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setDialog(null)} disabled={saving}>{tc("close")}</Button>
              <Button size="sm" disabled={saving} onClick={save}>{saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}{tc("save")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
