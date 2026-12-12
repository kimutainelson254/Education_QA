/**
 * Pure normalisation and parsing helpers matching App_A_Departmental/Code.js rules.
 */

export function trimCell(val: unknown): string {
  return String(val ?? "").trim();
}

export function nullableText(val: unknown): string | null {
  const s = trimCell(val);
  return s === "" ? null : s;
}

export function parseIntOrNull(val: unknown): number | null {
  const s = trimCell(val);
  if (!s) return null;
  const n = Number.parseInt(s.replace(/,/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function parseFloatOrNull(val: unknown): number | null {
  const s = trimCell(val).replace(/%$/, "");
  if (!s) return null;
  const n = Number.parseFloat(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Normalises Excel/Google Sheets serial dates, dd/MM/yyyy, yyyy-MM-dd, or ISO strings to YYYY-MM-DD.
 */
export function normalizeIsoDate(raw: unknown): string | null {
  const s = trimCell(raw);
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }

  // dd/MM/yyyy or d/M/yyyy
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${month}-${day}`;
  }

  // Google Sheets unformatted date serial (days since 1899-12-30)
  if (/^\d{4,6}(?:\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 90000) {
      const epochMs = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400_000;
      return new Date(epochMs).toISOString().slice(0, 10);
    }
  }

  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) {
    // Shift +3h for Africa/Nairobi before extracting YYYY-MM-DD
    return new Date(parsed + 3 * 3600_000).toISOString().slice(0, 10);
  }
  return s;
}

export function normalizeMonthKey(raw: unknown): string | null {
  const s = trimCell(raw);
  if (!s) return null;
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  const iso = normalizeIsoDate(s);
  return iso && /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : s;
}

export function normalizePersonKey(raw: unknown): string {
  return trimCell(raw).toLowerCase().replace(/\s+/g, " ");
}

/**
 * Detects tabs (such as `Daily`) where Row 1 holds data instead of column headers.
 * Prevents dropping Row 1 during import and prevents exposing Row 1 PII as headers.
 */
export function isLikelyDataRowNotHeader(row1: string[]): boolean {
  if (!row1 || row1.length === 0) return false;
  const iso = normalizeIsoDate(row1[0]);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return true;
  return row1.some((cell) => {
    const c = trimCell(cell);
    return (c.includes("@") && c.includes(".")) || /^https?:\/\//i.test(c);
  });
}

/** Heuristic matching `isNonObsDailyRow_` in App_A_Departmental/Code.js. */
export function isNonObsDailyRow(cells: string[]): boolean {
  const cleanliness = trimCell(cells[14]);
  const book = trimCell(cells[28]);
  const obsCount = trimCell(cells[25]);
  const rubrics = trimCell(cells[27]);
  const notes = trimCell(cells[23]);
  return !cleanliness && !book && !obsCount && !rubrics && notes !== "";
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
