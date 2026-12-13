"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPeriodTextDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import { CheckCircle2, ChevronDown, ChevronUp, FileStack, Printer, Sparkles } from "lucide-react";
import {
  AiActionStatus,
  InfoTip,
  PdfLink,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";

interface CompilerPreview {
  lessonsObserved: number;
  avgScorePct: number | null;
  submissionsCount: number;
  openActionsCount: number;
  recurringThemes: Array<{ text: string; periods: string[]; count: number }>;
  submissions: Array<{
    officer: string | null;
    section: string | null;
    lessons: number | null;
    avg: number | null;
    pdfUrl: string | null;
    status: string | null;
  }>;
}

interface CompiledRow {
  id: string;
  reportType: string | null;
  period: string | null;
  generatedBy: string | null;
  version: number | null;
  status: string | null;
  execSummary: string | null;
  strategicReco: string | null;
  docUrl: string | null;
  pdfUrl: string | null;
}

export function CompilerWorkspace() {
  const [reportType, setReportType] = useState<"Weekly" | "Monthly">("Weekly");
  const [period, setPeriod] = useState("");
  const [preview, setPreview] = useState<CompilerPreview | null>(null);
  const [compiled, setCompiled] = useState<CompiledRow[]>([]);
  const [execSummary, setExecSummary] = useState("");
  const [strategicReco, setStrategicReco] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAllSubmitted, setShowAllSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async (typeVal = reportType, periodVal = period) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({ type: typeVal });
      if (periodVal) qs.set("period", periodVal);
      const res = await fetch(`/api/department/compiler?${qs.toString()}`);
      const json = (await res.json()) as {
        reportType?: "Weekly" | "Monthly";
        period?: string;
        preview?: CompilerPreview;
        compiled?: CompiledRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load department compiler.");
      if (json.period) setPeriod(json.period);
      if (json.preview) setPreview(json.preview);
      setCompiled(json.compiled || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load compiler.");
    } finally {
      setLoading(false);
    }
  }, [reportType, period]);

  useEffect(() => {
    void load("Weekly", "");
  }, [load]);

  async function draftWithAi() {
    if (!preview) return;
    setBusy(true);
    setAiStatus(null);
    try {
      const promptContext = `Draft a concise 3-paragraph Executive Summary for the ${reportType} consolidated QA report (${period}). Lessons observed: ${
        preview.lessonsObserved
      }, avg score: ${preview.avgScorePct ?? "N/A"}%, submissions: ${
        preview.submissionsCount
      }, open actions: ${preview.openActionsCount}, recurring themes: ${preview.recurringThemes
        .map((t) => t.text)
        .join("; ")}`;
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "Department Compiler",
          promptContext,
          scrubRoster: false,
        }),
      });
      const json = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "AI draft failed.");
      setExecSummary(json.text);
      setAiStatus({
        ok: true,
        text: `Drafted executive summary with AI (${json.model || "Gemini"}).`,
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "AI draft unavailable.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveDraftVersion(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/department/compiler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          reportType,
          period,
          execSummary,
          strategicReco,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save compiled version.");
      setNotice(json.message || "Saved compiled draft.");
      await load(reportType, period);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: string, status: "Draft" | "Reviewed" | "Sent") {
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/department/compiler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_status", id, status }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Status update failed.");
      setNotice(json.message || `Updated to ${status}.`);
      await load(reportType, period);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PrintOrientation orientation="portrait" />
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Department Report Compiler
            </h1>
            <InfoTip text="Consolidates QUASO team reports without double-counting covered officers, tracks Draft -> Reviewed -> Sent versions, and prints on A4 letterhead." />
          </div>
          <p className="text-sm text-[#55536B]">Period: {formatPeriodTextDMY(period)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-white p-1 text-xs font-semibold">
            {(["Weekly", "Monthly"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setReportType(t);
                  void load(t, "");
                }}
                className={`rounded-lg px-3 py-1.5 ${
                  reportType === t ? "bg-[#1B1361] text-white" : "text-[#55536B]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              printWithTitle(
                `ELM_QA_Department_${reportType}_Report_${formatPeriodTextDMY(period).replace(/\//g, "-")}`,
                "portrait"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print A4
          </button>
        </div>
      </div>

      {notice ? (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}
      {errorMsg ? <UxErrorBanner title="Compiler error." reason={errorMsg} /> : null}

      <PrintLetterhead
        title="Consolidated QA Department Report"
        subtitle={`${reportType} Departmental Compilation`}
        meta={`Period: ${formatPeriodTextDMY(period)}`}
      />

      {loading ? (
        <SkeletonCard rows={5} />
      ) : preview ? (
        <form
          onSubmit={saveDraftVersion}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-5"
        >
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl bg-[#F6F7FB] p-3">
              <p className="text-[#55536B]">Total lessons</p>
              <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                {preview.lessonsObserved}
              </p>
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3">
              <p className="text-[#55536B]">Department average</p>
              <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                {preview.avgScorePct !== null ? `${preview.avgScorePct}%` : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3">
              <p className="text-[#55536B]">Officer submissions</p>
              <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                {preview.submissionsCount}
              </p>
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3">
              <p className="text-[#55536B]">Open actions</p>
              <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                {preview.openActionsCount}
              </p>
            </div>
          </div>

          {preview.recurringThemes.length > 0 ? (
            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 text-xs space-y-1.5">
              <p className="font-bold text-[#1B1361]">Recurring themes clustered across reports</p>
              {preview.recurringThemes.map((t, i) => (
                <p key={i} className="text-[#18153A]">
                  • {t.text}{" "}
                  <span className="text-[#55536B]">({t.count} submission(s))</span>
                </p>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold">
              Executive summary (Education Manager)
              <textarea
                rows={4}
                value={execSummary}
                onChange={(e) => setExecSummary(e.target.value)}
                placeholder="Three crisp paragraphs covering submission status, metrics vs previous period, and priority concerns..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Department strategic recommendations
              <textarea
                rows={4}
                value={strategicReco}
                onChange={(e) => setStrategicReco(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
          </div>

          <div className="no-print space-y-3 border-t border-[#E4E6F0] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void draftWithAi()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-2 text-xs font-bold text-[#1B1361]"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                Draft executive summary with AI
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A]"
              >
                <FileStack className="h-4 w-4" strokeWidth={1.75} />
                Save new compiled version
              </button>
            </div>
            <AiActionStatus status={aiStatus} />
          </div>
        </form>
      ) : null}

      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Compiled report versions ({compiled.length})
            </h2>
            {compiled.length > 3 ? (
              <p className="text-xs text-[#55536B]">
                {showAllSubmitted
                  ? `Showing latest ${Math.min(compiled.length, 30)} compiled reports.`
                  : `Showing latest 3 of ${compiled.length} compiled reports.`}
              </p>
            ) : null}
          </div>
          {compiled.length > 3 ? (
            <button
              type="button"
              onClick={() => setShowAllSubmitted((v) => !v)}
              aria-expanded={showAllSubmitted}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
            >
              {showAllSubmitted ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
                  Collapse older (keep 3)
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
                  Show all ({Math.min(compiled.length, 30)})
                </>
              )}
            </button>
          ) : null}
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Period &amp; type</th>
                <th className="p-3 text-left">Version</th>
                <th className="p-3 text-left">Generated by</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Files &amp; workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {(showAllSubmitted ? compiled.slice(0, 30) : compiled.slice(0, 3)).map((c) => (
                <tr key={c.id}>
                  <td className="p-3 font-semibold">
                    {formatPeriodTextDMY(c.period)} · {c.reportType}
                  </td>
                  <td className="p-3 tabular-nums">v{c.version ?? 1}</td>
                  <td className="p-3 text-[#55536B]">{c.generatedBy}</td>
                  <td className="p-3 text-center">
                    <StatusBadge
                      label={c.status || "Draft"}
                      tone={c.status === "Sent" ? "green" : c.status === "Reviewed" ? "navy" : "amber"}
                    />
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2">
                    {c.pdfUrl ? <PdfLink href={c.pdfUrl} label="PDF" /> : null}
                    {c.status !== "Reviewed" ? (
                      <button
                        type="button"
                        onClick={() => void setStatus(c.id, "Reviewed")}
                        className="rounded-lg border border-[#CFCDE0] px-2.5 py-1 font-semibold text-[#1B1361]"
                      >
                        Mark reviewed
                      </button>
                    ) : null}
                    {c.status !== "Sent" ? (
                      <button
                        type="button"
                        onClick={() => void setStatus(c.id, "Sent")}
                        className="rounded-lg bg-[#1B1361] px-2.5 py-1 font-semibold text-white"
                      >
                        Mark sent
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {compiled.length > 3 ? (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setShowAllSubmitted((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D4D6E4] bg-[#FAFBFD] px-4 py-1.5 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
            >
              {showAllSubmitted ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
                  Collapse older reports
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
                  Show {Math.min(compiled.length, 30) - 3} more submitted reports
                </>
              )}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
