"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateTimeDMY } from "@/lib/qa/date-format";
import { Database, Download, HardDriveDownload, ShieldCheck } from "lucide-react";
import { SkeletonCard, ToastBanner, UxErrorBanner } from "./ui/feedback";

interface SnapshotRow {
  id: string;
  fileName: string;
  sizeBytes: number;
  uploadedByEmail: string;
  createdAt: string;
  downloadUrl: string;
}

export function BackupPanel() {
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tools/backup");
      const json = (await res.json()) as { snapshots?: SnapshotRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not load backup snapshots.");
      setSnapshots(json.snapshots || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load backups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createSnapshot() {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/tools/backup", { method: "POST" });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not create backup.");
      setNotice(json.message || "Backup snapshot created.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Backup creation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-2">
            <HardDriveDownload className="h-4.5 w-4.5 text-[#1B1361]" strokeWidth={1.75} />
            Weekly Full-Table Snapshots &amp; D1 Time Travel
          </h2>
          <p className="text-xs text-[#55536B] mt-0.5">
            Every Sunday at 09:00 EAT, all 18 QA tables are archived into private audited JSON snapshots. Downloads require HOD sign-in.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void createSnapshot()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
          {busy ? "Exporting..." : "Create backup snapshot"}
        </button>
      </div>

      {errorMsg ? <UxErrorBanner title="Backup check failed." reason={errorMsg} /> : null}

      <div className="rounded-xl border border-[#CFCDE0] bg-[#F6F7FB] p-3.5 text-xs text-[#18153A] space-y-1">
        <p className="font-bold flex items-center gap-1.5 text-[#1B1361]">
          <ShieldCheck className="h-4 w-4 text-[#15803D]" strokeWidth={1.75} />
          30-Day Point-in-Time Recovery (D1 Time Travel)
        </p>
        <p className="text-[#55536B]">
          To restore D1 to any minute in the past 30 days, check the current bookmark with{" "}
          <code>npx wrangler d1 time-travel info quaso-dashboard-db-staging --env staging</code> and restore via{" "}
          <code>npx wrangler d1 time-travel restore ... --timestamp=&lt;ISO&gt;</code> (see <code>docs/BACKUP_RECOVERY.md</code>).
        </p>
      </div>

      {loading ? (
        <SkeletonCard rows={2} />
      ) : snapshots.length === 0 ? (
        <p className="text-xs text-[#55536B]">
          No backup snapshots saved yet. Click &ldquo;Create backup snapshot&rdquo; above or wait for Sunday&apos;s automated job.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-2.5 text-left">Snapshot file</th>
                <th className="p-2.5 text-left">Created (UTC)</th>
                <th className="p-2.5 text-left">Triggered by</th>
                <th className="p-2.5 text-right">Size</th>
                <th className="p-2.5 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {snapshots.map((s) => (
                <tr key={s.id} className="hover:bg-[#F6F7FB]">
                  <td className="p-2.5 font-mono font-semibold text-[#1B1361]">{s.fileName}</td>
                  <td className="p-2.5 tabular-nums text-[#55536B]">
                    {formatDateTimeDMY(s.createdAt)}
                  </td>
                  <td className="p-2.5 text-[#55536B]">{s.uploadedByEmail}</td>
                  <td className="p-2.5 text-right tabular-nums">
                    {Math.max(1, Math.round(s.sizeBytes / 1024))} KB
                  </td>
                  <td className="p-2.5 text-right">
                    <a
                      href={s.downloadUrl}
                      className="inline-flex items-center gap-1 font-bold text-[#1B1361] underline"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      JSON
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ToastBanner message={notice} onDismiss={() => setNotice("")} />
    </section>
  );
}
