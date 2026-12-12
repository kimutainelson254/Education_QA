"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderLock,
  ListChecks,
  RefreshCw,
} from "lucide-react";

interface ProbeRow {
  id: string;
  note: string;
  createdByEmail: string;
  createdAt: string;
}

interface QueueRow {
  id: string;
  jobType: string;
  status: string;
  processedAt: string;
}

interface SheetTabInfo {
  sheetId: number;
  title: string;
  populatedRows: number;
  headers: string[];
}

interface ImportResult {
  runId: string;
  mode: string;
  tabStats: Array<{
    tabName: string;
    totalSheetRows: number;
    newCount: number;
    changedCount: number;
    unchangedCount: number;
    rejectedCount: number;
  }>;
  comparison: {
    tabsCompared: Array<{ tabName: string; sheetRows: number; d1Rows: number }>;
    observationsByMonth: Array<{ month: string; sheetCount: number; d1Count: number }>;
    avgScoreByCampus: Array<{ campus: string; sheetAvg: number | null; d1Avg: number | null }>;
    unmappedTabs: Array<{ title: string; sheetId: number }>;
  };
}

export function Phase1Console({
  user,
}: {
  user: { name: string; email: string; role: string };
}) {
  const [d1Rows, setD1Rows] = useState<ProbeRow[]>([]);
  const [r2Text, setR2Text] = useState<string>("");
  const [queueLogs, setQueueLogs] = useState<QueueRow[]>([]);
  const [sheetTabs, setSheetTabs] = useState<SheetTabInfo[] | null>(null);
  const [importRes, setImportRes] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  async function testD1() {
    setBusy("d1");
    setNotice("");
    setErrorMsg("");
    try {
      const postRes = await fetch("/api/phase1/d1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "DEMO TEST staging D1 write" }),
      });
      if (!postRes.ok) throw new Error("Could not write to D1.");
      const getRes = await fetch("/api/phase1/d1");
      const data = (await getRes.json()) as { rows?: ProbeRow[] };
      setD1Rows(data.rows || []);
      setNotice("D1 write and read succeeded.");
    } catch {
      setErrorMsg("Could not complete the D1 check. Check your D1 binding and migrations.");
    } finally {
      setBusy("");
    }
  }

  async function testFiles() {
    setBusy("files");
    setNotice("");
    setErrorMsg("");
    try {
      const postRes = await fetch("/api/phase1/files", { method: "POST" });
      if (!postRes.ok) throw new Error("Could not store private file.");
      const getRes = await fetch("/api/phase1/files");
      const data = (await getRes.json()) as { content?: string };
      setR2Text(data.content || "");
      setNotice("Private D1 file upload and signed-in read succeeded.");
    } catch {
      setErrorMsg("Could not complete the private file storage check.");
    } finally {
      setBusy("");
    }
  }

  async function testQueue() {
    setBusy("queue");
    setNotice("");
    setErrorMsg("");
    try {
      const postRes = await fetch("/api/phase1/queue", { method: "POST" });
      if (!postRes.ok) throw new Error("Could not enqueue job.");
      await new Promise((r) => setTimeout(r, 800));
      const getRes = await fetch("/api/phase1/queue");
      const data = (await getRes.json()) as { logs?: QueueRow[] };
      setQueueLogs(data.logs || []);
      setNotice("Queue message sent and logged.");
    } catch {
      setErrorMsg("Could not complete the Queue check. Check your Queue producer and consumer bindings.");
    } finally {
      setBusy("");
    }
  }

  async function inspectSheet() {
    setBusy("inspect");
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/phase2/inspect-sheet");
      const data = (await res.json()) as { tabs?: SheetTabInfo[]; error?: string; title?: string };
      if (!res.ok) throw new Error(data.error || "Could not inspect Sheet.");
      setSheetTabs(data.tabs || []);
      setNotice(`Inspected ${(data.tabs || []).length} tabs from Google Sheet (metadata only).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not inspect Sheet.");
    } finally {
      setBusy("");
    }
  }

  async function runImport(dryRun: boolean) {
    setBusy(dryRun ? "dry" : "live");
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/phase2/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const data = (await res.json()) as ImportResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setImportRes(data);
      setNotice(
        dryRun
          ? "Dry-run import completed (no D1 business rows changed)."
          : "Live one-way Sheet import completed into staging D1."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      {notice ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-4 py-3 text-sm font-medium text-[#B42318]">
          {errorMsg}
        </div>
      ) : null}

      {/* Phase 2: Read-Only Sheet Inspection & Idempotent Importer (HOD Only) */}
      {user.role === "HOD" ? (
        <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[#1B1361]">
              <FileSpreadsheet className="h-5 w-5" strokeWidth={1.75} />
              <div>
                <h3 className="font-serif text-base font-bold">
                  Phase 2 · Read-Only Google Sheet Sync &amp; Importer
                </h3>
                <p className="text-xs text-[#55536B]">
                  Reads Sheet structure and copies rows one way into staging D1. Never writes to Google Sheets.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!!busy}
                onClick={inspectSheet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
                {busy === "inspect" ? "Inspecting..." : "Inspect Sheet Tabs"}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => runImport(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
                {busy === "dry" ? "Running Dry-Run..." : "Dry-Run Import"}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => runImport(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Database className="h-4 w-4" strokeWidth={1.75} />
                {busy === "live" ? "Importing..." : "Run Staging Import"}
              </button>
            </div>
          </div>

          {sheetTabs ? (
            <div className="overflow-x-auto rounded-xl border border-[#E2E1EC]">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#EEEDF7] text-[#1B1361]">
                  <tr>
                    <th className="p-2.5 text-left">Tab Name</th>
                    <th className="p-2.5 text-left">Sheet ID (gid)</th>
                    <th className="p-2.5 text-right">Rows</th>
                    <th className="p-2.5 text-right">Columns</th>
                    <th className="p-2.5 text-left">Headers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E1EC]">
                  {sheetTabs.map((t) => (
                    <tr key={t.sheetId}>
                      <td className="p-2.5 font-semibold">{t.title}</td>
                      <td className="p-2.5 tabular-nums">{t.sheetId}</td>
                      <td className="p-2.5 text-right tabular-nums">{t.populatedRows}</td>
                      <td className="p-2.5 text-right tabular-nums">{t.headers.length}</td>
                      <td className="p-2.5 text-[#55536B]">{t.headers.join(", ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {importRes ? (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-[#E2E1EC]">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#EEEDF7] text-[#1B1361]">
                    <tr>
                      <th className="p-2.5 text-left">Tab ({importRes.mode})</th>
                      <th className="p-2.5 text-right">Sheet Rows</th>
                      <th className="p-2.5 text-right">D1 Rows</th>
                      <th className="p-2.5 text-right">New</th>
                      <th className="p-2.5 text-right">Changed</th>
                      <th className="p-2.5 text-right">Unchanged</th>
                      <th className="p-2.5 text-right">Rejected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E1EC] tabular-nums">
                    {importRes.tabStats.map((s) => {
                      const cmp = importRes.comparison.tabsCompared.find((c) => c.tabName === s.tabName);
                      return (
                        <tr key={s.tabName}>
                          <td className="p-2.5 font-semibold">{s.tabName}</td>
                          <td className="p-2.5 text-right">{s.totalSheetRows}</td>
                          <td className="p-2.5 text-right">{cmp?.d1Rows ?? 0}</td>
                          <td className="p-2.5 text-right text-[#24400A] font-semibold">{s.newCount}</td>
                          <td className="p-2.5 text-right">{s.changedCount}</td>
                          <td className="p-2.5 text-right text-[#55536B]">{s.unchangedCount}</td>
                          <td className="p-2.5 text-right text-[#B42318]">{s.rejectedCount}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="overflow-x-auto rounded-xl border border-[#E2E1EC]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#EEEDF7] text-[#1B1361]">
                      <tr>
                        <th className="p-2.5 text-left">Month</th>
                        <th className="p-2.5 text-right">Sheet Obs</th>
                        <th className="p-2.5 text-right">D1 Obs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E1EC] tabular-nums">
                      {importRes.comparison.observationsByMonth.map((m) => (
                        <tr key={m.month}>
                          <td className="p-2.5 font-semibold">{m.month}</td>
                          <td className="p-2.5 text-right">{m.sheetCount}</td>
                          <td className="p-2.5 text-right">{m.d1Count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E2E1EC]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#EEEDF7] text-[#1B1361]">
                      <tr>
                        <th className="p-2.5 text-left">Campus Unit</th>
                        <th className="p-2.5 text-right">Sheet Avg %</th>
                        <th className="p-2.5 text-right">D1 Avg %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E1EC] tabular-nums">
                      {importRes.comparison.avgScoreByCampus.map((c) => (
                        <tr key={c.campus}>
                          <td className="p-2.5 font-semibold">{c.campus}</td>
                          <td className="p-2.5 text-right">{c.sheetAvg ?? "—"}</td>
                          <td className="p-2.5 text-right">{c.d1Avg ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-[#1B1361]">
            <Database className="h-5 w-5" strokeWidth={1.75} />
            <h3 className="font-serif text-base font-bold">Cloudflare D1 Check</h3>
          </div>
          <p className="text-sm text-[#55536B]">
            Writes a DEMO TEST row to D1 and reads the latest entries back.
          </p>
          <button
            type="button"
            disabled={!!busy}
            onClick={testD1}
            className="w-full rounded-xl bg-[#1B1361] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy === "d1" ? "Testing D1..." : "Test D1 Read & Write"}
          </button>
          {d1Rows.length > 0 ? (
            <div className="rounded-xl bg-[#FAFAFD] p-3 text-xs text-[#18153A] tabular-nums">
              Latest row: {d1Rows[0].note} ({d1Rows[0].createdAt.slice(0, 19)}Z)
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-[#1B1361]">
            <FolderLock className="h-5 w-5" strokeWidth={1.75} />
            <h3 className="font-serif text-base font-bold">Private File Check (D1)</h3>
          </div>
          <p className="text-sm text-[#55536B]">
            Stores a DEMO TEST file privately in D1 and reads it through your signed-in session.
          </p>
          <button
            type="button"
            disabled={!!busy}
            onClick={testFiles}
            className="w-full rounded-xl bg-[#1B1361] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy === "files" ? "Testing Private File..." : "Test Private File Storage"}
          </button>
          {r2Text ? (
            <div className="rounded-xl bg-[#FAFAFD] p-3 text-xs text-[#18153A] break-words">
              {r2Text}
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-[#E2E1EC] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-[#1B1361]">
            <ListChecks className="h-5 w-5" strokeWidth={1.75} />
            <h3 className="font-serif text-base font-bold">Cloudflare Queue Check</h3>
          </div>
          <p className="text-sm text-[#55536B]">
            Sends a background job to the Queue and verifies consumer completion in D1.
          </p>
          <button
            type="button"
            disabled={!!busy}
            onClick={testQueue}
            className="w-full rounded-xl bg-[#1B1361] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy === "queue" ? "Sending Job..." : "Test Queue Job"}
          </button>
          {queueLogs.length > 0 ? (
            <div className="rounded-xl bg-[#FAFAFD] p-3 text-xs text-[#18153A] tabular-nums">
              {queueLogs[0].jobType}: {queueLogs[0].status} ({queueLogs[0].processedAt.slice(0, 19)}Z)
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
