/**
 * Shared display formatters for ELM QA Dashboard.
 * Internal DB/API filters keep YYYY-MM-DD; every user-visible date displays as DD/MM/YYYY.
 */

export function formatDateDMY(
  raw: string | null | undefined,
  fallback = "—"
): string {
  const s = String(raw || "").trim();
  if (!s) return fallback;

  // Already DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;

  // ISO YYYY-MM-DD (or timestamp starting with YYYY-MM-DD)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  // MM-DD short format fallback -> keep as DD/MM if encountered
  const mdMatch = s.match(/^(\d{2})-(\d{2})$/);
  if (mdMatch) {
    return `${mdMatch[2]}/${mdMatch[1]}`;
  }

  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return s;
  const eat = new Date(parsed.getTime() + 3 * 3600_000);
  const dd = String(eat.getUTCDate()).padStart(2, "0");
  const mm = String(eat.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = eat.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeDMY(
  raw: string | null | undefined,
  fallback = "—"
): string {
  const s = String(raw || "").trim();
  if (!s) return fallback;

  // Normalize "YYYY-MM-DD HH:mm" or ISO timestamp
  const parsed = new Date(s.includes("T") || s.endsWith("Z") ? s : s.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) {
    return formatDateDMY(s, fallback);
  }
  const eat = new Date(parsed.getTime() + 3 * 3600_000);
  const dd = String(eat.getUTCDate()).padStart(2, "0");
  const mm = String(eat.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = eat.getUTCFullYear();
  const hh = String(eat.getUTCHours()).padStart(2, "0");
  const min = String(eat.getUTCMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy}, ${hh}:${min} EAT`;
}

/** Formats any YYYY-MM-DD date substrings inside a period label/range into DD/MM/YYYY. */
export function formatPeriodTextDMY(
  raw: string | null | undefined,
  fallback = "—"
): string {
  const s = String(raw || "").trim();
  if (!s) return fallback;
  return s.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3/$2/$1");
}
