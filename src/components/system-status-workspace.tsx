"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDateTimeDMY } from "@/lib/qa/date-format";
import {
  Activity,
  Database,
  MailWarning,
  RefreshCw,
  Server,
} from "lucide-react";
import { SkeletonCard, StatusBadge, ToastBanner, UxErrorBanner } from "./ui/feedback";

interface StatusPayload {
  imports: Array<{
    id: string;
    mode: string;
    triggeredBy: string;
    status: string;
    startedAt: string;
    finishedAt: string;
  }>;
  rollups: {
    count: number;
    latestComputedAt: string | null;
    recent: Array<{
      periodType: string;
      periodKey: string;
      lessons: number;
      avgScorePct: number | null;
    }>;
  };
  queues: {
    probesCount: number;
    sentEmails: number;
    failedEmails: number;
    deferredEmails: number;
    recentFailures: Array<{
      id: string;
      recipientEmail: string;
      reminderType: string;
      status: string;
      errorMessage: string | null;
      eatDate: string;
    }>;
  };
  capacity: {
    storedFilesCount: number;
    storedFilesKb: number;
    activeSessionsCount: number;
  };
}

export function SystemStatusWorkspace() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/department/status");
      const json = (await res.json()) as StatusPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not load system status.");
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load system status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(action: "recompute_rollups" | "enqueue_sync") {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/department/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Maintenance action failed.");
      setNotice(json.message || "Completed.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            System Status &amp; Background Jobs
          </h1>
          <p className="text-sm text-[#55536B]">
            Last Google Sheet imports, pre-computed period rollups, queue failures, and D1 storage health.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("recompute_rollups")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
          >
            <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
            Recompute rollups
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("enqueue_sync")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Queue Sheet Sync
          </button>
        </div>
      </div>

      {errorMsg ? <UxErrorBanner title="Could not load system status." reason={errorMsg} /> : null}

      {loading || !data ? (
        <SkeletonCard rows={6} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B] flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-[#1B1361]" strokeWidth={1.75} />
                Last Sheet Import
              </p>
              <p className="mt-1 text-lg font-bold text-[#1B1361] tabular-nums">
                {data.imports[0]?.finishedAt ? formatDateTimeDMY(data.imports[0].finishedAt) : "None yet"}
              </p>
              <p className="text-[11px] text-[#55536B]">
                Mode: {data.imports[0]?.mode || "—"} ({data.imports[0]?.status || "—"})
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B] flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-[#1B1361]" strokeWidth={1.75} />
                Cached Period Rollups
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.rollups.count}
              </p>
              <p className="text-[11px] text-[#55536B]">
                Updated:{" "}
                {data.rollups.latestComputedAt
                  ? formatDateTimeDMY(data.rollups.latestComputedAt)
                  : "Pending"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B] flex items-center gap-1.5">
                <MailWarning className="h-3.5 w-3.5 text-[#1B1361]" strokeWidth={1.75} />
                Email Queue Health
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.queues.failedEmails} failed
              </p>
              <p className="text-[11px] text-[#55536B]">
                {data.queues.sentEmails} sent · {data.queues.deferredEmails} deferred
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B] flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-[#1B1361]" strokeWidth={1.75} />
                D1 Files &amp; Sessions
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.capacity.storedFilesKb.toLocaleString()} KB
              </p>
              <p className="text-[11px] text-[#55536B]">
                {data.capacity.storedFilesCount} private files · {data.capacity.activeSessionsCount} active sessions
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
              <div className="px-4 py-3 border-b border-[#E4E6F0] flex items-center justify-between">
                <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                  Recent Sheet Import Runs
                </h2>
                <Link href="/tools/sync" className="text-xs font-semibold text-[#1B1361] underline">
                  Sync &amp; Backups
                </Link>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#EEEDF7] text-[#1B1361]">
                  <tr>
                    <th className="p-2.5 text-left">Started (UTC)</th>
                    <th className="p-2.5 text-left">Mode</th>
                    <th className="p-2.5 text-left">By</th>
                    <th className="p-2.5 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E6F0]">
                  {data.imports.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2.5 tabular-nums">{formatDateTimeDMY(r.startedAt)}</td>
                      <td className="p-2.5 font-semibold">{r.mode}</td>
                      <td className="p-2.5 text-[#55536B] truncate max-w-[140px]">{r.triggeredBy}</td>
                      <td className="p-2.5">
                        <StatusBadge label={r.status} tone={r.status === "ok" ? "green" : "red"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
              <div className="px-4 py-3 border-b border-[#E4E6F0] flex items-center justify-between">
                <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                  Failed / Deferred Deliveries
                </h2>
                <Link href="/notifications" className="text-xs font-semibold text-[#1B1361] underline">
                  Manage deliveries
                </Link>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#EEEDF7] text-[#1B1361]">
                  <tr>
                    <th className="p-2.5 text-left">EAT Date</th>
                    <th className="p-2.5 text-left">Recipient</th>
                    <th className="p-2.5 text-left">Status</th>
                    <th className="p-2.5 text-left">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E6F0]">
                  {data.queues.recentFailures.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-[#55536B]">
                        No failed or deferred deliveries recorded.
                      </td>
                    </tr>
                  ) : (
                    data.queues.recentFailures.map((f) => (
                      <tr key={f.id}>
                        <td className="p-2.5 tabular-nums">{f.eatDate}</td>
                        <td className="p-2.5 truncate max-w-[150px]">{f.recipientEmail}</td>
                        <td className="p-2.5">
                          <StatusBadge label={f.status} tone={f.status === "Failed" ? "red" : "amber"} />
                        </td>
                        <td className="p-2.5 text-[#55536B] truncate max-w-[180px]">
                          {f.errorMessage || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ToastBanner message={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
