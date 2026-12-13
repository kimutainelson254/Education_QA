/**
 * Browser print & download naming utilities.
 * Ensures Save-to-PDF auto-suggests a meaningful filename and applies top-level
 * @page orientation reliably in Chrome/Edge without portrait/landscape mix-ups.
 */

export type PrintOrientationType = "portrait" | "landscape";

const STYLE_ELEMENT_ID = "elm-print-page-rule";

export function sanitizeDownloadName(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[-_]+|[-_]+$/g, "");
}

export function applyPageOrientation(orientation: PrintOrientationType): void {
  if (typeof document === "undefined") return;
  const margin = orientation === "landscape" ? "8mm" : "12mm";
  let el = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ELEMENT_ID;
  }
  el.textContent = `@page { size: A4 ${orientation}; margin: ${margin}; }`;
  // Keep it as the last stylesheet node in <head> so it cleanly overrides globals.css
  if (el.parentNode !== document.head) {
    document.head.appendChild(el);
  } else {
    document.head.appendChild(el);
  }
}

export function printWithTitle(
  filenameTitle: string,
  orientation: PrintOrientationType = "portrait"
): void {
  if (typeof window === "undefined") return;
  applyPageOrientation(orientation);
  const prevTitle = document.title;
  const cleanTitle = sanitizeDownloadName(filenameTitle);
  if (cleanTitle) {
    document.title = cleanTitle;
  }
  const restore = () => {
    document.title = prevTitle;
  };
  window.addEventListener("afterprint", restore, { once: true });
  window.print();
  window.setTimeout(restore, 4000);
}
