import fs from "node:fs";
import path from "node:path";
import { ELM_DEFAULT_BASE_URL } from "./constants.ts";
import type { IqaReportApiData, ElmAttachment } from "./builder.ts";

export interface WhoAmIResponse {
  unit?: string;
  name?: string;
  email?: string;
  role?: string;
  [key: string]: unknown;
}

export interface ReportStatusResponse {
  month?: string;
  open: boolean;
  closedReason?: string;
  due?: string;
  status?: string;
  review?: { status?: string; comment?: string } | null;
  followUpFromLastMonth?: Array<{
    activity?: string;
    where?: string;
    date?: string;
    owner?: string;
  }>;
  data?: Partial<IqaReportApiData>;
  [key: string]: unknown;
}

export interface CheckReportResponse {
  ready: boolean;
  missing?: string[];
  unknownKeys?: string[];
  [key: string]: unknown;
}

export class ElmApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ElmApiError";
    this.status = status;
  }
}

export interface ElmClientOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY_DELAYS = [500, 1500, 3000];
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function normalizeBaseUrl(raw?: string): string {
  const trimmed = String(raw || ELM_DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  return trimmed || ELM_DEFAULT_BASE_URL;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Client for the ELM Dashboard v1 Monthly IQA Report API (`Authorization: Bearer <ELM_KEY>`). */
export class ElmReportApiClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly retryDelaysMs: number[];
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(options: ElmClientOptions = {}) {
    const key = String(options.apiKey ?? process.env.ELM_KEY ?? "").trim();
    if (!key || key === "elm_your_key_here") {
      throw new ElmApiError(
        401,
        "ELM_KEY is missing. Add your elm_ key from the Education Manager to .env (ELM_KEY=elm_...)."
      );
    }
    this.apiKey = key;
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? process.env.ELM_REPORT_BASE_URL);
    this.fetchFn = options.fetchImpl ?? fetch;
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  private async requestJson<T>(method: string, route: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}/${route.replace(/^\/+/, "")}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
    };
    let serialized: string | undefined;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      serialized = JSON.stringify(body);
    }

    const attempts = this.retryDelaysMs.length + 1;
    let lastNetworkErr: unknown = null;

    for (let i = 0; i < attempts; i++) {
      let res: Response;
      try {
        res = await this.fetchFn(url, {
          method,
          headers,
          body: serialized,
        });
      } catch (err) {
        lastNetworkErr = err;
        if (i < this.retryDelaysMs.length) {
          await this.sleepFn(this.retryDelaysMs[i]);
          continue;
        }
        throw new ElmApiError(
          0,
          `Network error reaching ELM Dashboard (${err instanceof Error ? err.message : String(err)}).`
        );
      }

      const rawText = await res.text();
      let parsed: Record<string, unknown> | null = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      }

      if (res.ok) {
        return (parsed ?? {}) as T;
      }

      const serverMsg =
        (parsed && typeof parsed.error === "string" && parsed.error) ||
        (parsed && typeof parsed.message === "string" && parsed.message) ||
        rawText.slice(0, 300) ||
        `HTTP ${res.status}`;

      // Guide Section 8: never retry 4xx client errors; retry only 5xx server errors.
      if (res.status >= 500 && i < this.retryDelaysMs.length) {
        await this.sleepFn(this.retryDelaysMs[i]);
        continue;
      }

      throw new ElmApiError(res.status, serverMsg);
    }

    throw new ElmApiError(
      0,
      `Network error reaching ELM Dashboard (${lastNetworkErr instanceof Error ? lastNetworkErr.message : "unknown"}).`
    );
  }

  whoAmI(): Promise<WhoAmIResponse> {
    return this.requestJson<WhoAmIResponse>("GET", "me");
  }

  getForm(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>("GET", "report/form");
  }

  getReport(month: string): Promise<ReportStatusResponse> {
    return this.requestJson<ReportStatusResponse>(
      "GET",
      `report/${encodeURIComponent(month)}`
    );
  }

  saveAnswers(month: string, partialData: Partial<IqaReportApiData>): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>(
      "PATCH",
      `report/${encodeURIComponent(month)}`,
      { data: partialData }
    );
  }

  replaceAnswers(month: string, fullData: IqaReportApiData): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>(
      "PUT",
      `report/${encodeURIComponent(month)}`,
      { data: fullData }
    );
  }

  check(month: string): Promise<CheckReportResponse> {
    return this.requestJson<CheckReportResponse>(
      "POST",
      `report/${encodeURIComponent(month)}/check`
    );
  }

  submit(month: string): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>(
      "POST",
      `report/${encodeURIComponent(month)}/submit`
    );
  }

  async uploadPdfBytes(
    month: string,
    bytes: Uint8Array,
    fileName: string
  ): Promise<ElmAttachment> {
    if (bytes.byteLength === 0) {
      throw new ElmApiError(400, "The selected PDF file is empty.");
    }
    if (bytes.byteLength > MAX_PDF_BYTES) {
      throw new ElmApiError(400, "PDF exceeds the 10 MB upload limit.");
    }
    if (
      bytes.byteLength < 4 ||
      bytes[0] !== 0x25 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x44 ||
      bytes[3] !== 0x46
    ) {
      throw new ElmApiError(400, "The selected file is not a valid PDF document.");
    }

    const url = `${this.baseUrl}/report/${encodeURIComponent(month)}/files`;
    const cleanName = fileName.trim() || "IQA_Report.pdf";
    const attempts = this.retryDelaysMs.length + 1;

    for (let i = 0; i < attempts; i++) {
      const form = new FormData();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      form.append("file", new Blob([copy.buffer], { type: "application/pdf" }), cleanName);

      let res: Response;
      try {
        res = await this.fetchFn(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}` },
          body: form,
        });
      } catch (err) {
        if (i < this.retryDelaysMs.length) {
          await this.sleepFn(this.retryDelaysMs[i]);
          continue;
        }
        throw new ElmApiError(
          0,
          `Network error uploading PDF (${err instanceof Error ? err.message : String(err)}).`
        );
      }

      const text = await res.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      } catch {
        parsed = null;
      }

      if (res.ok && parsed && typeof parsed.id === "string") {
        return {
          id: parsed.id,
          name: typeof parsed.name === "string" ? parsed.name : cleanName,
          size: typeof parsed.size === "number" ? parsed.size : bytes.byteLength,
        };
      }

      const serverMsg =
        (parsed && typeof parsed.error === "string" && parsed.error) ||
        text.slice(0, 300) ||
        `HTTP ${res.status}`;
      if (res.status >= 500 && i < this.retryDelaysMs.length) {
        await this.sleepFn(this.retryDelaysMs[i]);
        continue;
      }
      throw new ElmApiError(res.status, serverMsg);
    }

    throw new ElmApiError(500, "Failed uploading PDF after retries.");
  }

  async uploadPdf(month: string, filePath: string): Promise<ElmAttachment> {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new ElmApiError(400, `PDF file not found: ${resolved}`);
    }
    const buf = fs.readFileSync(resolved);
    return this.uploadPdfBytes(month, new Uint8Array(buf), path.basename(resolved));
  }
}

export function createElmReportClient(options: ElmClientOptions = {}): ElmReportApiClient {
  return new ElmReportApiClient(options);
}
