"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDateDMY, formatPeriodTextDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileStack,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
} from "lucide-react";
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

const COMPILER_DRAFT_KEY = "quaso_compiler_draft_v1";

interface CompilerPreview {
  lessonsObserved: number;
  avgScorePct: number | null;
  submissionsCount: number;
  openActionsCount: number;
  recurringThemes: Array<{ text: string; periods: string[]; count: number }>;
  autoExecSummary?: string;
  autoStrategicReco?: string;
  analystReport?: {
    id: string;
    fileName: string | null;
    pdfUrl: string | null;
    uploadedBy: string | null;
    note: string | null;
  } | null;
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

function SectionHeading({
  num,
  title,
  subtitle,
}: {
  num: number;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1B1361] text-xs font-bold text-white">
          {num}
        </span>
        <h2 className="font-serif text-base font-bold text-[#1B1361]">{title}</h2>
      </div>
      {subtitle ? <p className="text-xs text-[#55536B] leading-relaxed">{subtitle}</p> : null}
    </div>
  );
}

export function CompilerWorkspace() {
  const [reportType, setReportType] = useState<"Weekly" | "Monthly">("Weekly");
  const [period, setPeriod] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [compilationMode, setCompilationMode] = useState<"auto" | "standard" | "non_obs">("auto");
  const [detectedNonObs, setDetectedNonObs] = useState(false);

  const [preview, setPreview] = useState<CompilerPreview | null>(null);
  const [scopeLabel, setScopeLabel] = useState("");
  const [canUploadAnalyst, setCanUploadAnalyst] = useState(false);
  const [hasPreviewed, setHasPreviewed] = useState(false);
  const [compiled, setCompiled] = useState<CompiledRow[]>([]);

  const [execSummary, setExecSummary] = useState("");
  const [strategicReco, setStrategicReco] = useState("");
  const [prevSnapshot, setPrevSnapshot] = useState<{
    execSummary: string;
    strategicReco: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [aiBusyField, setAiBusyField] = useState<string | null>(null);
  const [draftingFull, setDraftingFull] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    ok: boolean;
    text: string;
    target?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showAllSubmitted, setShowAllSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(
    async (
      typeVal: "Weekly" | "Monthly" = "Weekly",
      periodVal = "",
      modeVal: "auto" | "standard" | "non_obs" = "auto",
      fillSummaries = false
    ) => {
      if (fillSummaries) setPreviewing(true);
      else setLoading(true);
      setErrorMsg("");
      try {
        const qs = new URLSearchParams({ type: typeVal, mode: modeVal });
        if (periodVal) qs.set("period", periodVal);
        const res = await fetch(`/api/department/compiler?${qs.toString()}`);
        const json = (await res.json()) as {
          reportType?: "Weekly" | "Monthly";
          period?: string;
          weekEnd?: string;
          detectedNonObs?: boolean;
          scopeLabel?: string;
          canUploadAnalyst?: boolean;
          preview?: CompilerPreview;
          compiled?: CompiledRow[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Could not load department compiler.");
        if (json.reportType) setReportType(json.reportType);
        if (json.period) setPeriod(json.period);
        setWeekEnd(json.weekEnd || "");
        setDetectedNonObs(Boolean(json.detectedNonObs));
        setScopeLabel(json.scopeLabel || "");
        setCanUploadAnalyst(Boolean(json.canUploadAnalyst));
        setPreview(json.preview || null);
        setCompiled(json.compiled || []);
        if (fillSummaries && json.preview) {
          setHasPreviewed(true);
          if (json.preview.autoExecSummary) {
            setExecSummary((prev) => (prev.trim() ? prev : json.preview!.autoExecSummary!));
          }
          if (json.preview.autoStrategicReco) {
            setStrategicReco((prev) => (prev.trim() ? prev : json.preview!.autoStrategicReco!));
          }
          setNotice(
            `Preview updated for ${formatPeriodTextDMY(json.period || periodVal)}: ${json.preview.submissionsCount} officer report(s) and ${json.preview.lessonsObserved} observation(s).`
          );
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not load department compiler.");
      } finally {
        setLoading(false);
        setPreviewing(false);
      }
    },
    []
  );

  useEffect(() => {
    void load("Weekly", "", "auto", false);
  }, [load]);

  // Restore local draft on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(COMPILER_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, string>;
      if (d.execSummary) setExecSummary(d.execSummary);
      if (d.strategicReco) setStrategicReco(d.strategicReco);
    } catch {
      // ignore invalid draft
    }
  }, []);

  function saveDraftToLocal(explicit = false) {
    try {
      localStorage.setItem(
        COMPILER_DRAFT_KEY,
        JSON.stringify({ execSummary, strategicReco })
      );
      if (explicit) setNotice("Department report draft saved on this device.");
    } catch {
      if (explicit) setErrorMsg("Could not save draft locally.");
    }
  }

  useEffect(() => {
    if (execSummary.trim() || strategicReco.trim()) {
      saveDraftToLocal(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [execSummary, strategicReco]);

  function buildCompilerAiContext(): string {
    if (!preview) return `Period: ${period} (${reportType} report).`;
    const themes = preview.recurringThemes.map((t) => `- ${t.text} (${t.count}x)`).join("\n");
    const officers = preview.submissions
      .map(
        (s) =>
          `${s.officer || "Officer"} (${s.section || "Department"}): ${s.lessons ?? 0} lessons, avg ${s.avg ?? "N/A"}%`
      )
      .join("; ");
    return [
      `Report type: ${reportType} executive report`,
      `Period: ${reportType === "Weekly" && weekEnd ? `${period} to ${weekEnd}` : period}`,
      reportType === "Weekly" && detectedNonObs
        ? "Mode: Non-observation / Executive summary"
        : "Mode: Standard observation compilation",
      `Total lessons observed: ${preview.lessonsObserved}, Department average: ${preview.avgScorePct ?? "N/A"}%, Officer submissions: ${preview.submissionsCount}, Open action items: ${preview.openActionsCount}`,
      officers ? `Submissions: ${officers}` : "",
      themes ? `Recurring themes:\n${themes}` : "",
      preview.autoStrategicReco
        ? `Officer recommendations:\n${preview.autoStrategicReco}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  async function draftSingleField(
    field: "execSummary" | "strategicReco",
    instruction: string
  ) {
    setAiBusyField(field);
    setAiStatus(null);
    const snap = { execSummary, strategicReco };
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: `Department ${reportType} Report`,
          fieldName: field,
          scrubRoster: true,
          promptContext: `${instruction}\n\nExisting draft:\n${snap[field] || "None"}\n\n${buildCompilerAiContext()}`,
        }),
      });
      const json = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "AI draft failed.");
      setPrevSnapshot(snap);
      if (field === "execSummary") setExecSummary(json.text);
      if (field === "strategicReco") setStrategicReco(json.text);
      setAiStatus({
        ok: true,
        text: `Drafted with AI (${json.model || "Gemini"}).`,
        target: field,
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "AI draft unavailable.",
        target: field,
      });
    } finally {
      setAiBusyField(null);
    }
  }

  async function draftFullCompilerWithAi() {
    setDraftingFull(true);
    setAiStatus(null);
    const snap = { execSummary, strategicReco };
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_full",
          reportType: `Department ${reportType} Report`,
          fieldName: "compilerFullDraft",
          fields: snap,
          promptContext: buildCompilerAiContext(),
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields)
        throw new Error(json.error || "Could not draft full department report with AI.");
      setPrevSnapshot(snap);
      if (json.fields.execSummary) setExecSummary(json.fields.execSummary);
      if (json.fields.strategicReco) setStrategicReco(json.fields.strategicReco);
      setAiStatus({
        ok: true,
        text: `Drafted consolidated report with AI (${json.model || "Gemini"}).`,
        target: "full",
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "AI full draft failed.",
        target: "full",
      });
    } finally {
      setDraftingFull(false);
    }
  }

  async function polishFullCompilerWithAi() {
    setPolishing(true);
    setAiStatus(null);
    const snap = { execSummary, strategicReco };
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "polish",
          reportType: `Department ${reportType} Report`,
          fields: snap,
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields)
        throw new Error(json.error || "Could not polish department report with AI.");
      setPrevSnapshot(snap);
      if (json.fields.execSummary) setExecSummary(json.fields.execSummary);
      if (json.fields.strategicReco) setStrategicReco(json.fields.strategicReco);
      setAiStatus({
        ok: true,
        text: `Polished consolidated report with AI (${json.model || "Gemini"}).`,
        target: "full",
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "AI polish failed.",
        target: "full",
      });
    } finally {
      setPolishing(false);
    }
  }

  function clearCompilerFields() {
    setExecSummary("");
    setStrategicReco("");
    setPrevSnapshot(null);
    setAiStatus(null);
    setConfirmClear(false);
    try {
      localStorage.removeItem(COMPILER_DRAFT_KEY);
    } catch {
      // ignore
    }
    setNotice("Department report fields cleared.");
  }

  async function submitCompiledVersion(e: React.FormEvent) {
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
      setNotice(json.message || "Saved compiled department report.");
      try {
        localStorage.removeItem(COMPILER_DRAFT_KEY);
      } catch {
        // ignore
      }
      await load(reportType, period, compilationMode, false);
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
      await load(reportType, period, compilationMode, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PrintOrientation orientation="portrait" />

      {/* Header */}
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Department report</h1>
            {scopeLabel ? (
              <span className="rounded-full border border-[#D4D6E4] bg-[#F6F7FB] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B1361]">
                {scopeLabel}
              </span>
            ) : null}
            <InfoTip text="Consolidates QUASO team reports without double-counting covered officers, links the Data Analyst upload for the period, and tracks Draft -> Reviewed -> Sent versions." />
          </div>
          <p className="text-sm text-[#55536B]">
            Preview the combined numbers, edit the executive summary, then create (or update) one
            consolidated department report for the period. Re-generating the same period saves a
            new tracked version.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            printWithTitle(
              `ELM_QA_Department_${reportType}_Report_${formatPeriodTextDMY(period).replace(/\//g, "-")}`,
              "portrait"
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
        >
          <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
          Print A4
        </button>
      </div>

      {notice ? (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}
      {errorMsg ? <UxErrorBanner title="Department compiler needs attention." reason={errorMsg} /> : null}

      <PrintLetterhead
        title="Consolidated QA Department Report"
        subtitle={`${reportType} Departmental Compilation`}
        meta={`Period: ${formatPeriodTextDMY(period)}`}
      />

      {loading ? (
        <SkeletonCard rows={5} />
      ) : (
        <form onSubmit={submitCompiledVersion} className="space-y-5">
          {/* 1. Report and period */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
            <SectionHeading num={1} title="Report and period" />

            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-semibold text-[#18153A]">
                <span>Report type</span>
                <select
                  value={reportType}
                  onChange={(e) => {
                    const nextType = e.target.value as "Weekly" | "Monthly";
                    setReportType(nextType);
                    setHasPreviewed(false);
                    void load(nextType, "", compilationMode, false);
                  }}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                >
                  <option value="Weekly">Weekly executive report</option>
                  <option value="Monthly">Monthly executive report</option>
                </select>
              </label>

              {reportType === "Weekly" ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
                    <label className="space-y-1 text-xs font-semibold text-[#18153A]">
                      <span>From (Saturday)</span>
                      <input
                        type="date"
                        aria-label="From Saturday date"
                        value={period}
                        onChange={(e) => {
                          setPeriod(e.target.value);
                          setHasPreviewed(false);
                          void load("Weekly", e.target.value, compilationMode, false);
                        }}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                      />
                    </label>
                    <div className="space-y-1 text-xs font-semibold text-[#18153A]">
                      <span>To (Wednesday)</span>
                      <div className="rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] px-3 py-2 text-xs font-semibold text-[#1B1361] tabular-nums">
                        {weekEnd ? formatDateDMY(weekEnd) : "—"}
                      </div>
                    </div>
                  </div>

                  <label className="block space-y-1 text-xs font-semibold text-[#18153A]">
                    <span>Weekly compilation mode</span>
                    <select
                      value={compilationMode}
                      onChange={(e) => {
                        const m = e.target.value as "auto" | "standard" | "non_obs";
                        setCompilationMode(m);
                        void load("Weekly", period, m, false);
                      }}
                      className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                    >
                      <option value="auto">Auto-detect (Standard or Executive Summary)</option>
                      <option value="standard">Standard observation compilation</option>
                      <option value="non_obs">Non-observation / Executive summary</option>
                    </select>
                  </label>
                </>
              ) : (
                <label className="block space-y-1 text-xs font-semibold text-[#18153A] max-w-xs">
                  <span>Month</span>
                  <input
                    type="month"
                    value={period}
                    onChange={(e) => {
                      setPeriod(e.target.value);
                      setHasPreviewed(false);
                      void load("Monthly", e.target.value, compilationMode, false);
                    }}
                    className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                  />
                </label>
              )}

              <button
                type="button"
                disabled={previewing}
                onClick={() => void load(reportType, period, compilationMode, true)}
                className="no-print flex w-full items-center justify-center gap-2 rounded-xl border border-[#1B1361]/25 bg-[#EEEDF7] px-4 py-2.5 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${previewing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                {previewing
                  ? "Previewing numbers..."
                  : hasPreviewed
                    ? "Preview updated ✓ Click to refresh"
                    : "Preview numbers and draft summary"}
              </button>
            </div>

            {preview ? (
              <div className="space-y-4 pt-2">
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

                {preview.submissions.length > 0 ? (
                  <div className="rounded-xl border border-[#E4E6F0] overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-[#FAFBFD] text-[#55536B] border-b border-[#E4E6F0]">
                        <tr>
                          <th className="py-2 px-3 text-left font-semibold">Officer</th>
                          <th className="py-2 px-3 text-left font-semibold">Section</th>
                          <th className="py-2 px-3 text-right font-semibold">Lessons</th>
                          <th className="py-2 px-3 text-right font-semibold">Avg %</th>
                          <th className="py-2 px-3 text-center font-semibold">Status</th>
                          <th className="py-2 px-3 text-right font-semibold">PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E6F0]">
                        {preview.submissions.map((s, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-medium text-[#18153A]">
                              {s.officer || "Officer"}
                            </td>
                            <td className="py-2 px-3 text-[#55536B]">{s.section || "—"}</td>
                            <td className="py-2 px-3 text-right tabular-nums">
                              {s.lessons ?? "—"}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums">
                              {s.avg !== null ? `${s.avg}%` : "—"}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <StatusBadge
                                label={s.status || "Submitted"}
                                tone={s.status === "Late" ? "amber" : "green"}
                              />
                            </td>
                            <td className="py-2 px-3 text-right">
                              {s.pdfUrl ? <PdfLink href={s.pdfUrl} label="PDF" /> : "D1"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {preview.recurringThemes.length > 0 ? (
                  <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 text-xs space-y-1.5">
                    <p className="font-bold text-[#1B1361]">
                      Recurring themes clustered across submissions
                    </p>
                    {preview.recurringThemes.map((t, i) => (
                      <p key={i} className="text-[#18153A]">
                        • {t.text}{" "}
                        <span className="text-[#55536B]">({t.count} submission(s))</span>
                      </p>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Data Analyst report for this period (shown only when uploaded or user can upload) */}
          {canUploadAnalyst || preview?.analystReport ? (
            <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-2.5 text-xs">
              <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                Data Analyst report for this period
              </h2>
              {preview?.analystReport ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2]/60 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#24400A]">
                      {preview.analystReport.fileName || "Data Analyst report"}
                    </p>
                    <p className="text-[11px] text-[#55536B]">
                      Uploaded by {preview.analystReport.uploadedBy || "Data Analyst"}
                      {preview.analystReport.note ? ` · ${preview.analystReport.note}` : ""}
                    </p>
                  </div>
                  {preview.analystReport.pdfUrl ? (
                    <PdfLink href={preview.analystReport.pdfUrl} label="Open PDF" />
                  ) : null}
                </div>
              ) : (
                <p className="text-[#55536B]">
                  Press &ldquo;Preview numbers and draft summary&rdquo; to check whether the Data
                  Analyst has uploaded a report for this period.
                </p>
              )}
              {canUploadAnalyst ? (
                <Link
                  href="/department/analyst"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1B1361] hover:underline"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Upload for the Data Analyst
                </Link>
              ) : null}
            </section>
          ) : null}

          {/* 2. Executive summary */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading num={2} title="Executive summary" />
            <textarea
              rows={5}
              aria-label="Executive summary"
              value={execSummary}
              onChange={(e) => setExecSummary(e.target.value)}
              placeholder="Press Preview to build a summary from the data"
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm"
            />
            <div className="no-print space-y-2">
              <button
                type="button"
                disabled={aiBusyField === "execSummary"}
                onClick={() =>
                  void draftSingleField(
                    "execSummary",
                    `Write or polish a concise 3-paragraph British English Executive Summary for the consolidated ${reportType} QA Department report using only the verified figures and anonymised issues below.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {aiBusyField === "execSummary" ? "Drafting..." : "Polish / Draft with AI"}
              </button>
              <p className="text-[11px] text-[#55536B]">
                The summary appears at the top of the department report. AI uses only totals and
                anonymised issue text.
              </p>
              {aiStatus?.target === "execSummary" ? <AiActionStatus status={aiStatus} /> : null}
            </div>
          </section>

          {/* 3. Strategic recommendation */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading num={3} title="Strategic recommendation" />
            <textarea
              rows={4}
              aria-label="Strategic recommendation"
              value={strategicReco}
              onChange={(e) => setStrategicReco(e.target.value)}
              placeholder="Press Preview to gather the officers' recommendations"
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm"
            />
            <div className="no-print space-y-2">
              <button
                type="button"
                disabled={aiBusyField === "strategicReco"}
                onClick={() =>
                  void draftSingleField(
                    "strategicReco",
                    "Synthesise 3–5 concise, high-impact strategic recommendations in British English under Pedagogical Trends & Training Needs based on the submissions and open actions below."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {aiBusyField === "strategicReco" ? "Drafting..." : "Draft with AI"}
              </button>
              <p className="text-[11px] text-[#55536B]">
                Printed under &ldquo;Pedagogical Trends &amp; Training Needs&rdquo;. The issues and
                action plan table is built from the officers&apos; tracked action items for the
                period.
              </p>
              {aiStatus?.target === "strategicReco" ? <AiActionStatus status={aiStatus} /> : null}
            </div>
          </section>

          {/* 4. Polish the whole report */}
          <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading
              num={4}
              title="Polish the whole report"
              subtitle="Rewrites the executive summary and the strategic recommendation as one formal report built from the officers' personal reports for the period. Everything stays editable. Press Preview first."
            />

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={draftingFull || polishing}
                onClick={() => void draftFullCompilerWithAi()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CFCDE0] bg-white px-4 py-2.5 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                {draftingFull ? "Drafting full report with AI..." : "Draft full report with AI"}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={polishing || draftingFull}
                  onClick={() => void polishFullCompilerWithAi()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {polishing ? "Polishing..." : "Polish Full Report with AI"}
                </button>
                {prevSnapshot ? (
                  <button
                    type="button"
                    onClick={() => {
                      setExecSummary(prevSnapshot.execSummary);
                      setStrategicReco(prevSnapshot.strategicReco);
                      setPrevSnapshot(null);
                      setAiStatus({ ok: true, text: "Reverted last AI edit.", target: "full" });
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Undo AI
                  </button>
                ) : null}
              </div>

              <AiActionStatus status={aiStatus} />

              <p className="text-[11px] text-[#55536B]">
                Polishes your Executive Summary and Strategic Recommendation in place with strict
                fact-lock for human review.
              </p>
            </div>
          </section>

          {/* Bottom Bar: Save draft · Clear · Create or update compiled report */}
          <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-3">
            {confirmClear ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#B42318]">
                  Clear the Executive summary and Strategic recommendation boxes?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearCompilerFields}
                    className="rounded-lg bg-[#B42318] px-3 py-1 font-semibold text-white"
                  >
                    Yes, clear form
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg border border-[#D4D6E4] bg-white px-3 py-1 font-semibold text-[#55536B]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => saveDraftToLocal(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-4 py-2.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F6F7FB]"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                Save draft
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F1B7B1] bg-white px-4 py-2.5 text-xs font-semibold text-[#B42318] hover:bg-[#FEF3F2]"
              >
                Clear
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50"
              >
                <FileStack className="h-4 w-4" strokeWidth={1.75} />
                {busy ? "Compiling..." : "Submit compiled report"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Compiled report versions (3 visible by default, collapsible) */}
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
