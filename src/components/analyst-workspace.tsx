"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { CheckCircle2, Trash2, Upload } from "lucide-react";
import { EmptyState, InfoTip, PdfLink, SkeletonCard, UxErrorBanner } from "./ui/feedback";

interface AnalystRow {
  id: string;
  uploadedAt: string | null;
  reportType: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  month: string | null;
  fileName: string | null;
  pdfUrl: string | null;
  uploadedBy: string | null;
  note: string | null;
}

export function AnalystWorkspace() {
  const [canUpload, setCanUpload] = useState(false);
  const [reports, setReports] = useState<AnalystRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [reportType, setReportType] = useState<"Weekly" | "Monthly">("Weekly");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [month, setMonth] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/department/analyst");
      const json = (await res.json()) as {
        canUpload?: boolean;
        reports?: AnalystRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load analyst uploads.");
      setCanUpload(Boolean(json.canUpload));
      setReports(json.reports || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load analyst uploads.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadPdf(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setErrorMsg("Choose a PDF file before uploading.");
      return;
    }
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("reportType", reportType);
      if (reportType === "Weekly") {
        fd.append("periodStart", periodStart);
        fd.append("periodEnd", periodEnd);
      } else {
        fd.append("month", month);
      }
      fd.append("note", note);

      const res = await fetch("/api/department/analyst", { method: "POST", body: fd });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Upload failed.");
      setNotice(json.message || "PDF uploaded.");
      setFile(null);
      setNote("");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteRow(id: string) {
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch(`/api/department/analyst?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Delete failed.");
      setNotice(json.message || "Deleted.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center">
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            Data Analyst PDF Reports
          </h1>
          <InfoTip text="Uploaded PDFs are validated by content header (%PDF-) and stored privately in D1 storage, accessible strictly to signed-in team members." />
        </div>
        <p className="text-sm text-[#55536B]">
          Weekly and monthly analytical uploads tracked alongside QA officer submissions.
        </p>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}
      {errorMsg ? <UxErrorBanner title="Upload needs attention." reason={errorMsg} /> : null}

      {canUpload ? (
        <form
          onSubmit={uploadPdf}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4 text-xs"
        >
          <h2 className="font-serif text-base font-bold text-[#1B1361]">Upload PDF report</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 font-semibold">
              Report type
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as "Weekly" | "Monthly")}
                className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
              >
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
              </select>
            </label>
            {reportType === "Weekly" ? (
              <>
                <label className="space-y-1 font-semibold">
                  Week start
                  <input
                    type="date"
                    required
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                  />
                </label>
                <label className="space-y-1 font-semibold">
                  Week end
                  <input
                    type="date"
                    required
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                  />
                </label>
              </>
            ) : (
              <label className="space-y-1 font-semibold">
                Month
                <input
                  type="month"
                  required
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                />
              </label>
            )}
            <label className="space-y-1 font-semibold">
              PDF file (max 7 MB) *
              <input
                type="file"
                accept="application/pdf"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-[#D4D6E4] px-2.5 py-1.5 font-normal"
              />
            </label>
          </div>

          <input
            type="text"
            placeholder="Optional summary note..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2"
          />

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            {busy ? "Uploading..." : "Upload PDF"}
          </button>
        </form>
      ) : null}

      {loading ? (
        <SkeletonCard rows={4} />
      ) : reports.length === 0 ? (
        <EmptyState title="No Analyst PDFs uploaded yet" description="Use the form above to attach weekly or monthly analysis PDFs." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Period &amp; type</th>
                <th className="p-3 text-left">File</th>
                <th className="p-3 text-left">Uploaded by</th>
                <th className="p-3 text-left">Note</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {reports.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-semibold">
                    {r.reportType}:{" "}
                    {r.month ||
                      `${formatDateDMY(r.periodStart, "")} – ${formatDateDMY(r.periodEnd, "")}`}
                  </td>
                  <td className="p-3">{r.fileName}</td>
                  <td className="p-3 text-[#55536B]">{r.uploadedBy}</td>
                  <td className="p-3 text-[#55536B]">{r.note || "—"}</td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2">
                    {r.pdfUrl ? <PdfLink href={r.pdfUrl} label="Open PDF" /> : null}
                    {canUpload ? (
                      <button
                        type="button"
                        aria-label={`Delete ${r.fileName}`}
                        onClick={() => void deleteRow(r.id)}
                        className="rounded-lg p-1 text-[#B42318] hover:bg-[#FDECEA]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
