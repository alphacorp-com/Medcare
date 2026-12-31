"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { jsonInit } from "@/components/programs/form-bits";
import { ScanField } from "@/components/shared/scan-field";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api-client";
import { STAFF_CADRES_BY_CODE } from "@/lib/hr/cadres";
import { StaffFileView } from "./StaffFileView";
import { DeadlineBadge, FILE_KEYS, useFileError, type StaffFile, type StaffFileRow } from "./shared";

// Everyone still in the facility (MODULE_HR read). `onlyDeadlines` keeps the files where a
// contract ends or a credential expires soon, the most urgent first.
export function FilesTab({ onlyDeadlines }: { onlyDeadlines: boolean }) {
  const t = useTranslations("staffFile");
  const fileError = useFileError();
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({ queryKey: [FILE_KEYS.list], queryFn: () => apiFetch<{ data: StaffFileRow[] }>("/api/v1/hr/staff-files") });

  // A staff card read at the desk opens its file. The server reads the code and answers only
  // for a file of this facility.
  const lookup = useMutation({
    mutationFn: (code: string) => apiFetch<{ data: { id: string } }>("/api/v1/hr/staff-files/card-lookup", jsonInit("POST", { code })),
    onSuccess: ({ data }) => setOpenId(data.id),
    onError: (error) => toast.error(fileError(error)),
  });

  const needle = search.trim().toLowerCase();
  let rows = (list.data?.data ?? []).filter((row) => !needle || row.fullName.toLowerCase().includes(needle) || (row.matricule ?? "").toLowerCase().includes(needle));
  if (onlyDeadlines) rows = rows.filter((row) => row.deadlines.length > 0).sort((a, b) => a.deadlines[0].date.localeCompare(b.deadlines[0].date));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2 top-2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} className="h-8 pl-8 text-xs" />
        </div>
        {!onlyDeadlines && <div className="w-full max-w-sm"><ScanField label={t("scan_card")} onScan={(raw) => lookup.mutate(raw)} disabled={lookup.isPending} /></div>}
      </div>
      <div className="rounded border border-slate-200 bg-white shadow-sm">
        {list.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : list.isError ? (
          <p className="p-4 text-xs text-red-600">{fileError(list.error)}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{onlyDeadlines ? t("no_deadline") : t("no_staff")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((row) => {
              const missing = [row.missing.contract && t("missing_contract"), row.missing.phone && t("missing_phone"), row.missing.emergencyContact && t("missing_emergency")].filter(Boolean);
              return (
                <li key={row.id}>
                  <button type="button" onClick={() => setOpenId(row.id)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">{row.fullName}{row.matricule && <span className="font-normal text-slate-500"> · {row.matricule}</span>}</div>
                      <div className="text-[11px] text-slate-600">
                        {[STAFF_CADRES_BY_CODE.get(row.cadre)?.label ?? row.cadre, row.departmentName, row.contract ? `${row.contract.position} (${t(`contract_${row.contract.kind}`)})` : null].filter(Boolean).join(" · ")}
                      </div>
                      {!onlyDeadlines && missing.length > 0 && <div className="text-[11px] text-slate-400">{t("to_complete", { items: missing.join(", ") })}</div>}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {row.deadlines.map((deadline) => <DeadlineBadge key={deadline.id} deadline={deadline} withLabel />)}
                      {!onlyDeadlines && <span className="text-[11px] text-slate-500">{t("counts", { credentials: row.credentials, documents: row.documents })}</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {openId && <FileDialog id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function FileDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const fileError = useFileError();
  const file = useQuery({ queryKey: [FILE_KEYS.file, id], queryFn: () => apiFetch<{ data: StaffFile }>(`/api/v1/hr/staff-files/${id}`) });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-slate-50 sm:max-w-2xl">
        <DialogHeader><DialogTitle>{t("file_title")}</DialogTitle></DialogHeader>
        {file.isLoading ? (
          <div className="flex h-24 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : file.data ? (
          <StaffFileView file={file.data.data} />
        ) : (
          <p className="text-xs text-red-600">{fileError(file.error)}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
