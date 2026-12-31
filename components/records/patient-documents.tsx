"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { FileText, ImageIcon, Loader2, Lock, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store/useAppStore";
import { ACCEPTED_DOCUMENT_TYPES, DOCUMENT_CATEGORIES, MAX_DOCUMENT_BYTES, type DocumentCategory } from "@/lib/records/documents";
import { cn } from "@/lib/utils";

// Documents attached to a patient's file (docs/adr/0011). Every rule is enforced by the server.

interface PatientDocumentRow {
  id: string;
  stayId: string | null;
  title: string | null;
  category: DocumentCategory;
  fileName: string | null;
  mimeType: string;
  sizeBytes: number;
  isConfidential: boolean;
  uploadedById: string;
  createdAt: string;
  removedAt: string | null;
  removedById: string | null;
  removeReason: string | null;
  // Confidential and not readable by this user: no title, cannot be opened.
  hidden: boolean;
}

const KNOWN_ERRORS = new Set([
  "file_required", "file_too_large", "unsupported_type", "invalid_title", "invalid_category", "invalid_stay", "reason_required",
  "already_removed", "confidential_document", "document_not_found",
]);
const selectClass = "flex h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400";
const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} Mo`);

// `stayId`: only the documents of that stay, and new ones are attached to it.
export function PatientDocuments({ patientId, stayId }: { patientId: string; stayId?: string }) {
  const t = useTranslations("patientDocuments");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const hasPermission = useAppStore((state) => state.hasPermission);
  const canUpload = hasPermission("MODULE_CORE_PATIENT", "create");
  const canRemove = hasPermission("MODULE_CORE_PATIENT", "update");
  const queryKey = ["patient-documents", patientId, stayId ?? null];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => apiFetch<{ data: PatientDocumentRow[]; userNames: Record<string, string> }>(`/api/v1/patients/${patientId}/documents${stayId ? `?stayId=${stayId}` : ""}`),
  });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [removing, setRemoving] = useState<PatientDocumentRow | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const errorMessage = (code: unknown) => (typeof code === "string" && KNOWN_ERRORS.has(code) ? t(`error_${code}`) : t("error_generic"));
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["patient-documents", patientId] });

  const remove = async () => {
    if (!removing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/patients/${patientId}/documents/${removing.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(errorMessage(json.code));
        return;
      }
      toast.success(t("removed_toast"));
      setRemoving(null);
      setReason("");
      refresh();
    } catch {
      toast.error(t("error_generic"));
    } finally {
      setSaving(false);
    }
  };

  const documents = data?.data ?? [];
  const names = data?.userNames ?? {};
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500">{t("hint", { size: formatSize(MAX_DOCUMENT_BYTES) })}</p>
        {canUpload && (
          <Button size="sm" onClick={() => setUploadOpen(true)}>
            <Paperclip className="mr-2 h-3.5 w-3.5" /> {t("add")}
          </Button>
        )}
      </div>
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-slate-300" /></div>
      ) : isError ? (
        <p className="py-10 text-center text-xs text-red-600">{t("error_load")}</p>
      ) : documents.length === 0 ? (
        <p className="py-10 text-center text-xs italic text-slate-400">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
          {documents.map((doc) => {
            const Icon = doc.hidden ? Lock : doc.mimeType === "application/pdf" ? FileText : ImageIcon;
            return (
              <li key={doc.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5", doc.removedAt && "text-slate-400")}>
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                {doc.hidden ? (
                  <span className="italic text-slate-500">{t("hidden")}</span>
                ) : doc.removedAt ? (
                  <span className="font-semibold line-through">{doc.title}</span>
                ) : (
                  <a href={`/api/v1/patients/${patientId}/documents/${doc.id}/content`} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline">
                    {doc.title}
                  </a>
                )}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">{t(`category_${doc.category}`)}</span>
                {doc.isConfidential && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">{t("confidential")}</span>}
                <span className="text-slate-500">{formatSize(doc.sizeBytes)}</span>
                <span className="text-slate-500">{format(new Date(doc.createdAt), "dd/MM/yyyy HH:mm")} · {names[doc.uploadedById] ?? "—"}</span>
                {doc.removedAt ? (
                  <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                    {doc.hidden ? t("removed_short") : t("removed", { by: (doc.removedById && names[doc.removedById]) || "—", reason: doc.removeReason ?? "" })}
                  </span>
                ) : (
                  canRemove && !doc.hidden && (
                    <button type="button" className="ml-auto text-[11px] font-semibold text-red-600 hover:underline" onClick={() => setRemoving(doc)}>{t("remove")}</button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {uploadOpen && <UploadDialog patientId={patientId} stayId={stayId} onClose={() => setUploadOpen(false)} onDone={refresh} errorMessage={errorMessage} />}
      {removing && (
        <Dialog open onOpenChange={(open) => !open && setRemoving(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader><DialogTitle>{t("remove_title")}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-xs">
              <p className="text-slate-500">{t("remove_hint")}</p>
              <Input value={reason} maxLength={255} placeholder={t("remove_reason")} onChange={(e) => setReason(e.target.value)} className="h-8 text-xs" />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setRemoving(null)} disabled={saving}>{tc("cancel")}</Button>
              <Button size="sm" className="bg-red-600 hover:bg-red-700" disabled={saving || reason.trim().length < 3} onClick={remove}>{t("remove")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function UploadDialog({ patientId, stayId, onClose, onDone, errorMessage }: { patientId: string; stayId?: string; onClose: () => void; onDone: () => void; errorMessage: (code: unknown) => string }) {
  const t = useTranslations("patientDocuments");
  const tc = useTranslations("common");
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", category: "external_result" as DocumentCategory, isConfidential: false });
  const [saving, setSaving] = useState(false);
  const tooLarge = file !== null && file.size > MAX_DOCUMENT_BYTES;

  const pick = (picked: File | null) => {
    setFile(picked);
    // The file's name, without its extension, as a first title.
    if (picked && !form.title.trim()) setForm((f) => ({ ...f, title: picked.name.replace(/\.[^.]*$/, "").slice(0, 150) }));
  };
  const save = async () => {
    if (!file) return;
    setSaving(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("title", form.title);
      body.set("category", form.category);
      body.set("isConfidential", String(form.isConfidential));
      if (stayId) body.set("stayId", stayId);
      const res = await fetch(`/api/v1/patients/${patientId}/documents`, { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(errorMessage(res.status === 413 ? "file_too_large" : json.code));
        return;
      }
      toast.success(t("saved_toast"));
      onDone();
      onClose();
    } catch {
      toast.error(t("error_generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t("add_title")}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("file")}</span>
            <input ref={fileInput} type="file" accept={ACCEPTED_DOCUMENT_TYPES.join(",")} onChange={(e) => pick(e.target.files?.[0] ?? null)} className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold" />
            <span className={cn("block text-[11px]", tooLarge ? "font-semibold text-red-600" : "text-slate-500")}>{tooLarge ? t("error_file_too_large") : t("file_hint", { size: formatSize(MAX_DOCUMENT_BYTES) })}</span>
          </label>
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("title")}</span>
            <Input value={form.title} maxLength={150} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="h-8 text-xs" />
          </label>
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("category")}</span>
            <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as DocumentCategory }))} className={selectClass}>
              {DOCUMENT_CATEGORIES.map((category) => <option key={category} value={category}>{t(`category_${category}`)}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={form.isConfidential} onChange={(e) => setForm((f) => ({ ...f, isConfidential: e.target.checked }))} className="mt-0.5" />
            <span>
              <span className="font-semibold">{t("confidential")}</span>
              <span className="block text-[11px] text-slate-500">{t("confidential_hint")}</span>
            </span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>{tc("cancel")}</Button>
          <Button size="sm" disabled={saving || !file || tooLarge || form.title.trim().length < 2} onClick={save}>
            {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
            {tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
