import { importPKCS8, SignJWT } from "jose";
import { isLikelyDataRowNotHeader } from "./normalize";

const SHEETS_READONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface SheetMetadataTab {
  sheetId: number;
  title: string;
  index: number;
  gridRowCount: number;
  gridColumnCount: number;
}

export interface SheetInventoryTab extends SheetMetadataTab {
  headers: string[];
  populatedRows: number;
}

/**
 * Obtains a short-lived read-only OAuth2 access token from a Google Cloud
 * service account JSON key stored in Worker secrets. Never logs key values.
 */
export async function getReadOnlySheetsToken(saJsonRaw: string): Promise<string> {
  const parsed = JSON.parse(saJsonRaw) as ServiceAccountJson;
  if (!parsed?.client_email || !parsed?.private_key) {
    throw new Error("Service account JSON is incomplete.");
  }

  const pkcs8 = parsed.private_key.replace(/\\n/g, "\n");
  const key = await importPKCS8(pkcs8, "RS256");
  const nowSec = Math.floor(Date.now() / 1000);
  const audience = parsed.token_uri || GOOGLE_TOKEN_URL;

  const assertion = await new SignJWT({ scope: SHEETS_READONLY_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(parsed.client_email)
    .setSubject(parsed.client_email)
    .setAudience(audience)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3000)
    .sign(key);

  const res = await fetch(audience, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!res.ok) {
    throw new Error(`Could not authenticate service account with Google (${res.status}).`);
  }

  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error("Google did not return a Sheets access token.");
  }
  return json.access_token;
}

export async function fetchSpreadsheetTabs(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; timeZone: string; tabs: SheetMetadataTab[] }> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?includeGridData=false&fields=properties(title,timeZone),sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Sheets metadata request failed (${res.status}). Confirm Viewer sharing.`);
  }
  const data = (await res.json()) as {
    properties?: { title?: string; timeZone?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        index?: number;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };
  return {
    title: data.properties?.title || "",
    timeZone: data.properties?.timeZone || "Africa/Nairobi",
    tabs: (data.sheets || []).map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || ""),
      index: Number(s.properties?.index ?? 0),
      gridRowCount: Number(s.properties?.gridProperties?.rowCount ?? 0),
      gridColumnCount: Number(s.properties?.gridProperties?.columnCount ?? 0),
    })),
  };
}

/** Reads row values for a specific Sheet tab range. Strictly read-only. */
export async function fetchSheetRangeValues(
  token: string,
  spreadsheetId: string,
  rangeA1: string
): Promise<string[][]> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(rangeA1)}?valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Could not read range ${rangeA1} (${res.status}).`);
  }
  const json = (await res.json()) as { values?: unknown[][] };
  return (json.values || []).map((row) =>
    (row || []).map((cell) => (cell === null || cell === undefined ? "" : String(cell)))
  );
}

/** Batch reads multiple A1 ranges in a single HTTP request (stays well under Worker subrequest caps). */
export async function batchFetchSheetRanges(
  token: string,
  spreadsheetId: string,
  rangesA1: string[]
): Promise<Array<{ range: string; values: string[][] }>> {
  const params = new URLSearchParams({
    valueRenderOption: "FORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
  });
  for (const r of rangesA1) params.append("ranges", r);
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Sheets batchGet failed (${res.status}).`);
  }
  const json = (await res.json()) as {
    valueRanges?: Array<{ range?: string; values?: unknown[][] }>;
  };
  return (json.valueRanges || []).map((vr, i) => ({
    range: vr.range || rangesA1[i] || "",
    values: (vr.values || []).map((row) =>
      (row || []).map((cell) => (cell === null || cell === undefined ? "" : String(cell)))
    ),
  }));
}

/**
 * Returns only tab titles, gid numbers, Row 1 headers, and populated row counts.
 * Never returns row 2+ cell values or PII.
 */
export async function inspectSpreadsheetMetadataOnly(
  saJsonRaw: string,
  spreadsheetId: string
): Promise<{ title: string; timeZone: string; tabs: SheetInventoryTab[] }> {
  const token = await getReadOnlySheetsToken(saJsonRaw);
  const meta = await fetchSpreadsheetTabs(token, spreadsheetId);
  if (meta.tabs.length === 0) return { title: meta.title, timeZone: meta.timeZone, tabs: [] };

  const headerRanges = meta.tabs.map((t) => `'${t.title.replace(/'/g, "''")}'!1:1`);
  const colARanges = meta.tabs.map((t) => `'${t.title.replace(/'/g, "''")}'!A1:A`);
  const [headerResults, colAResults] = await Promise.all([
    batchFetchSheetRanges(token, spreadsheetId, headerRanges),
    batchFetchSheetRanges(token, spreadsheetId, colARanges),
  ]);

  const tabs: SheetInventoryTab[] = meta.tabs.map((tab, i) => {
    const rawRow1 = ((headerResults[i]?.values || [])[0] || []).map((h) => h.trim());
    const colA = colAResults[i]?.values || [];
    const dataStartsAtRow1 = isLikelyDataRowNotHeader(rawRow1);
    const headers = dataStartsAtRow1
      ? ["(No header row in Sheet; positional columns A..AO — Row 1 is data)"]
      : rawRow1;
    const dataColA = dataStartsAtRow1 ? colA : colA.slice(1);
    const populatedRows = dataColA.filter((r) => (r[0] || "").trim() !== "").length;
    return {
      ...tab,
      headers,
      populatedRows,
    };
  });

  return {
    title: meta.title,
    timeZone: meta.timeZone,
    tabs,
  };
}
