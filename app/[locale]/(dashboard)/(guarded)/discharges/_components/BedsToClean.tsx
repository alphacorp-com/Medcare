"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { Check, Loader2, SprayCan } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type BedToClean = { id: string; code: string; label: string; departmentName: string | null; cleaningSince: string | null };

// Beds a patient has left: they are offered to no admission until declared ready here.
// Renders nothing when no bed is waiting. `refreshToken` changes after each discharge.
export function BedsToClean({ refreshToken, canMarkReady }: { refreshToken: number; canMarkReady: boolean }) {
  const t = useTranslations("discharges.cleaning");
  const dateLocale = useLocale() === "fr" ? fr : enUS;
  const [beds, setBeds] = useState<BedToClean[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/beds/cleaning")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error("load failed");
        if (!cancelled) setBeds(json.data);
      })
      // The discharge list stays usable without this panel.
      .catch(() => {
        if (!cancelled) setBeds([]);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken, reload]);

  const markReady = async (bed: BedToClean) => {
    setBusyId(bed.id);
    try {
      const res = await fetch(`/api/v1/beds/${bed.id}/cleaned`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.code === "bed_not_cleaning" ? t("already_ready") : t("error"));
      } else {
        toast.success(t("ready_toast", { bed: bed.label }));
      }
    } catch {
      toast.error(t("error"));
    } finally {
      setBusyId(null);
      setReload((value) => value + 1);
    }
  };

  if (beds.length === 0) return null;

  return (
    <section className="rounded border border-amber-200 bg-amber-50 p-3">
      <h2 className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
        <SprayCan className="h-3.5 w-3.5" /> {t("title", { count: beds.length })}
      </h2>
      <p className="mt-0.5 text-[11px] text-amber-800">{t("hint")}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {beds.map((bed) => (
          <li key={bed.id} className="flex items-center gap-3 rounded border border-amber-200 bg-white px-3 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800">{bed.label}</div>
              <div className="text-[10px] text-slate-500">
                {[bed.departmentName, bed.cleaningSince ? t("since", { duration: formatDistanceToNow(new Date(bed.cleaningSince), { locale: dateLocale }) }) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            {canMarkReady && (
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busyId !== null} onClick={() => markReady(bed)}>
                {busyId === bed.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                {t("mark_ready")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
