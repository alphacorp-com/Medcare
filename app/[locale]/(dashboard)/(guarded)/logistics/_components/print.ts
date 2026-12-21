import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { renderDocument, type PrintableDocument } from "@/lib/logistics/print-html";

// Name, address and phone of the facility, for the header of printed documents.
export function useFacility() {
  const query = useQuery({
    queryKey: ["settings", "organization"],
    queryFn: () => apiFetch<{ name: string; address: string | null; contactPhone: string | null }>("/api/v1/settings/organization"),
  });
  return { name: query.data?.name ?? "", address: query.data?.address ?? null, phone: query.data?.contactPhone ?? null };
}

// Opens the document in its own window and prints it, so the application's menus never
// end up on paper. Must run from a click (popup blockers).
export function printDocument(doc: PrintableDocument): boolean {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(renderDocument(doc));
  win.document.close();
  win.focus();
  win.print();
  return true;
}
