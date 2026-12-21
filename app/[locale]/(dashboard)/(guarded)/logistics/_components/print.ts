import { renderDocument, type PrintableDocument } from "@/lib/logistics/print-html";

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
