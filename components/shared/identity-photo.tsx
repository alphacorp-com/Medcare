"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, Loader2, Trash2, User } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// The identity photo of a patient or of a staff member (docs/adr/0023), with the controls to
// set, replace and remove it for whoever may. The server checks the right again.

// What is sent: a 3:4 portrait, small enough for a file header and a printed card.
const WIDTH = 360;
const HEIGHT = 480;

// Crops the middle of the picture to 3:4 and re-encodes it as a JPEG. Drawing it again also
// drops what a phone writes into the file (place, date, device).
async function toIdentityPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height);
    const sourceWidth = WIDTH / scale;
    const sourceHeight = HEIGHT / scale;
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("unreadable");
    // A transparent PNG would turn black in a JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(bitmap, (bitmap.width - sourceWidth) / 2, (bitmap.height - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, WIDTH, HEIGHT);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("unreadable"))), "image/jpeg", 0.85));
  } finally {
    bitmap.close();
  }
}

// The photo as a data URL, for a PDF template (which cannot send the session's cookie itself).
export async function photoDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("no_photo");
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("unreadable"));
    reader.readAsDataURL(blob);
  });
}

const KNOWN_ERRORS = new Set(["file_required", "file_too_large", "unsupported_type", "unreadable", "no_photo", "forbidden"]);

interface IdentityPhotoProps {
  // The photo route of the person: /api/v1/patients/:id/photo or /api/v1/hr/staff-files/:id/photo.
  url: string;
  // Fingerprint sent with the person's file; null when the person has no photo.
  version: string | null;
  name: string;
  editable: boolean;
  onChanged: () => void;
  className?: string;
}

export function IdentityPhoto({ url, version, name, editable, onChanged, className }: IdentityPhotoProps) {
  const t = useTranslations("photo");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // What the server has just accepted, shown until the person's file is read again with its
  // new fingerprint: on a slow connection that second read can take several seconds, during
  // which the frame would otherwise still show the previous state.
  const [pending, setPending] = useState<{ version: string | null; preview: string | null } | null>(null);
  // The fingerprint moved: the file has been read again, the server's state takes over.
  // (State adjusted while rendering, as React documents for state derived from a prop.)
  if (pending !== null && pending.version !== version) setPending(null);
  // The preview is a blob: URL of the cropped picture; released once it is no longer shown.
  const preview = pending?.preview ?? null;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const hasPhoto = pending ? pending.preview !== null : version !== null;

  const fail = (error: unknown) => {
    if (error instanceof ApiError && error.status === 413) return toast.error(t("errors.file_too_large"));
    const code = error instanceof Error ? error.message : "";
    if (KNOWN_ERRORS.has(code)) return toast.error(t(`errors.${code}`));
    // A permission refusal of the patient routes already comes as a full bilingual sentence.
    toast.error(error instanceof ApiError && error.status === 403 ? error.message : t("errors.generic"));
  };

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      onChanged();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const send = (file: File) =>
    run(async () => {
      const photo = await toIdentityPhoto(file).catch(() => { throw new Error("unreadable"); });
      const body = new FormData();
      body.append("file", photo, "photo.jpg");
      await apiFetch(url, { method: "PUT", body });
      setPending({ version, preview: URL.createObjectURL(photo) });
    }, t("saved"));

  const remove = () => {
    if (window.confirm(t("confirm_remove"))) void run(async () => {
      await apiFetch(url, { method: "DELETE" });
      setPending({ version, preview: null });
    }, t("removed"));
  };

  const control = "absolute flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-blue-600 disabled:opacity-50";

  return (
    <div className={cn("relative h-20 w-[60px] shrink-0", className)}>
      {hasPhoto ? (
        // Served by an authenticated route of the application: the image optimizer, which
        // fetches without the user's session, could not read it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview ?? `${url}?v=${version}`} alt={t("alt", { name })} className="h-full w-full rounded-lg border border-slate-200 bg-slate-100 object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-300" aria-hidden>
          <User className="h-7 w-7" />
        </div>
      )}
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/70" role="status" aria-label={t("saving")}>
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        </div>
      )}
      {editable && (
        <>
          <input
            ref={input} type="file" accept="image/jpeg,image/png" className="sr-only" tabIndex={-1} aria-hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so that choosing the same file again is still a change.
              event.target.value = "";
              if (file) void send(file);
            }}
          />
          <button type="button" className={cn(control, "-bottom-1.5 -right-1.5")} disabled={busy} aria-label={t(hasPhoto ? "replace" : "add")} title={t(hasPhoto ? "replace" : "add")} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          </button>
          {hasPhoto && (
            <button type="button" className={cn(control, "-right-1.5 -top-1.5 hover:text-red-600")} disabled={busy} aria-label={t("remove")} title={t("remove")} onClick={remove}>
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
