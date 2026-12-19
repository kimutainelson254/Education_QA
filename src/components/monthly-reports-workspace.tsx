"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import {
  AiActionStatus,
  EmptyState,
  InfoTip,
  PdfLink,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";
import { SchoolClosedBanner } from "./ui/school-closed-banner";

interface MonthlyWeeklyRow {
  id: string;
  weekStart: string;
  weekEnd: string;
  officerName: string;
  lessonsObserved: number;
  avgScore: number | null;
  lateBuses: number;
  daysReported: number;
  overview: string;
}

interface MonthlyComputed {
  lessonsObserved: number;
  prevLessonsObserved: number;
  avgScore: number | null;
  prevAvgScore: number | null;
  daysReported: number;
  lateBuses: number;
  weeksIncluded: string[];
  recurringIssues: Array<{ text: string; periods: string[]; count: number }>;
  weeklyCount: number;
  weeklyBreakdown?: MonthlyWeeklyRow[];
  actionsSummary?: {
    openCount: number;
    overdueCount: number;
    closedCount: number;
    summaryText: string;
  };
  autoOverview?: string;
  autoTraining?: string;
  autoPacing?: string;
  autoCommendations?: string;
  autoRecommendations?: string;
}

interface MonthlyReportRow {
  id: string;
  month: string | null;
  officerName: string | null;
  lessonsObserved: number | null;
  avgScore: number | null;
  lateBuses: number | null;
  status: string | null;
  pdfUrl: string | null;
}

export function MonthlyReportsWorkspace() {
  const MONTHLY_DRAFT_KEY = "quaso_monthly_draft_v1";
  const [month, setMonth] = useState("");
  const [prevMonth, setPrevMonth] = useState("");
  const [computed, setComputed] = useState<MonthlyComputed | null>(null);
  const [reports, setReports] = useState<MonthlyReportRow[]>([]);

  const [overview, setOverview] = useState("");
  const [keyIssues, setKeyIssues] = useState("");
  const [actionsStatus, setActionsStatus] = useState("");
  const [training, setTraining] = useState("");
  const [pacingCurriculum, setPacingCurriculum] = useState("");
  const [commendations, setCommendations] = useState("");
  const [prioritiesNextMonth, setPrioritiesNextMonth] = useState("");

  const [loading, setLoading] = useState(true);
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);
  const [monthSchoolDays, setMonthSchoolDays] = useState<number>(20);
  const [pulling, setPulling] = useState(false);
  const [aiBusyField, setAiBusyField] = useState<string | null>(null);
  const [draftingFull, setDraftingFull] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string; target?: string } | null>(null);
  const [showAllSubmitted, setShowAllSubmitted] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [prevSnapshot, setPrevSnapshot] = useState<Record<string, string> | null>(null);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const applyPulledMonth = useCallback((c: MonthlyComputed, overwriteIfBlankOnly: boolean) => {
    setComputed(c);
    if (c.recurringIssues.length > 0 && (!overwriteIfBlankOnly || !keyIssues.trim())) {
      setKeyIssues(
        c.recurringIssues.map((i) => `- ${i.text} (raised in ${i.count} week(s))`).join("\n")
      );
    }
    if (!overwriteIfBlankOnly) {
      if (!overview.trim() && c.autoOverview) setOverview(c.autoOverview);
      if (!actionsStatus.trim() && c.actionsSummary?.summaryText) {
        setActionsStatus(c.actionsSummary.summaryText);
      }
      if (!training.trim() && c.autoTraining) setTraining(c.autoTraining);
      if (!pacingCurriculum.trim() && c.autoPacing) setPacingCurriculum(c.autoPacing);
      if (!commendations.trim() && c.autoCommendations) setCommendations(c.autoCommendations);
      if (!prioritiesNextMonth.trim() && c.autoRecommendations) {
        setPrioritiesNextMonth(c.autoRecommendations);
      }
    }
  }, [keyIssues, overview, actionsStatus, training, pacingCurriculum, commendations, prioritiesNextMonth]);

  const loadMonth = useCallback(async (targetMonth?: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = targetMonth ? `?month=${encodeURIComponent(targetMonth)}` : "";
      const res = await fetch(`/api/reports/monthly${qs}`);
      const json = (await res.json()) as {
        month?: string;
        prevMonth?: string;
        closureStatus?: SchoolClosureStatus;
        monthSchoolDays?: number;
        computed?: MonthlyComputed;
        reports?: MonthlyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load monthly statistics.");
      if (json.month) setMonth(json.month);
      if (json.prevMonth) setPrevMonth(json.prevMonth);
      if (json.closureStatus) setClosureStatus(json.closureStatus);
      if (typeof json.monthSchoolDays === "number") setMonthSchoolDays(json.monthSchoolDays);
      if (json.computed) {
        setComputed(json.computed);
        if (json.computed.recurringIssues.length > 0) {
          setKeyIssues((prev) =>
            prev.trim()
              ? prev
              : json.computed!.recurringIssues
                  .map((i) => `- ${i.text} (raised in ${i.count} week(s))`)
                  .join("\n")
          );
        }
      }
      setReports(json.reports || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load monthly report.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  // Restore local Monthly draft on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MONTHLY_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, string>;
      if (d.overview) setOverview(d.overview);
      if (d.keyIssues) setKeyIssues(d.keyIssues);
      if (d.actionsStatus) setActionsStatus(d.actionsStatus);
      if (d.training) setTraining(d.training);
      if (d.pacingCurriculum) setPacingCurriculum(d.pacingCurriculum);
      if (d.commendations) setCommendations(d.commendations);
      if (d.prioritiesNextMonth) setPrioritiesNextMonth(d.prioritiesNextMonth);
    } catch {
      // ignore invalid stored draft
    }
  }, []);

  function saveDraftToLocal(explicit = false) {
    try {
      localStorage.setItem(
        MONTHLY_DRAFT_KEY,
        JSON.stringify({
          overview,
          keyIssues,
          actionsStatus,
          training,
          pacingCurriculum,
          commendations,
          prioritiesNextMonth,
        })
      );
      if (explicit) setNotice("Monthly draft saved on this device.");
    } catch {
      if (explicit) setErrorMsg("Could not save monthly draft locally.");
    }
  }

  useEffect(() => {
    const anyText = [
      overview,
      keyIssues,
      actionsStatus,
      training,
      pacingCurriculum,
      commendations,
      prioritiesNextMonth,
    ].some((v) => v.trim().length > 0);
    if (anyText) saveDraftToLocal(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    overview,
    keyIssues,
    actionsStatus,
    training,
    pacingCurriculum,
    commendations,
    prioritiesNextMonth,
  ]);

  function clearMonthlyFields() {
    setOverview("");
    setKeyIssues("");
    setActionsStatus("");
    setTraining("");
    setPacingCurriculum("");
    setCommendations("");
    setPrioritiesNextMonth("");
    setPrevSnapshot(null);
    setAiStatus(null);
    setConfirmClear(false);
    try {
      localStorage.removeItem(MONTHLY_DRAFT_KEY);
    } catch {
      // ignore
    }
    setNotice("Monthly report form cleared.");
  }

  async function pullMonthlyAnalysis() {
    setPulling(true);
    setErrorMsg("");
    setNotice("");
    try {
      const qs = month ? `?month=${encodeURIComponent(month)}` : "";
      const res = await fetch(`/api/reports/monthly${qs}`);
      const json = (await res.json()) as {
        month?: string;
        prevMonth?: string;
        computed?: MonthlyComputed;
        reports?: MonthlyReportRow[];
        error?: string;
      };
      if (!res.ok || !json.computed) {
        throw new Error(json.error || "Could not pull monthly analysis.");
      }
      if (json.month) setMonth(json.month);
      if (json.prevMonth) setPrevMonth(json.prevMonth);
      applyPulledMonth(json.computed, false);
      if (json.reports) setReports(json.reports);
      setNotice(
        `Pulled ${json.computed.weeklyCount} weekly report(s), ${json.computed.lessonsObserved} lesson observation(s), and ${json.computed.recurringIssues.length} recurring theme(s) for ${json.month || month}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not pull monthly analysis.");
    } finally {
      setPulling(false);
    }
  }

  function snapshotMonthly() {
    return {
      overview,
      keyIssues,
      actionsStatus,
      training,
      pacingCurriculum,
      commendations,
      prioritiesNextMonth,
    };
  }

  function buildMonthlyAiContext(): string {
    if (!computed) return `Month: ${month} (previous: ${prevMonth}).`;
    const weekLines = (computed.weeklyBreakdown || [])
      .map(
        (w) =>
          `${w.weekStart} to ${w.weekEnd} (${w.officerName || "Officer"}): ${w.lessonsObserved} lessons, avg ${w.avgScore ?? "N/A"}%, ${w.lateBuses} late buses. ${w.overview ? `Summary: ${w.overview.slice(0, 180)}` : ""}`
      )
      .join("\n");
    const issueLines = computed.recurringIssues
      .map((i) => `- ${i.text} (${i.count} week(s))`)
      .join("\n");
    return [
      `Month: ${month} vs ${prevMonth}`,
      `Lessons observed: ${computed.lessonsObserved} (previous month: ${computed.prevLessonsObserved})`,
      `Average observation score: ${computed.avgScore ?? "N/A"}% (previous month: ${computed.prevAvgScore ?? "N/A"}%)`,
      `Days reported: ${computed.daysReported}, Late buses: ${computed.lateBuses}, Weekly reports compiled: ${computed.weeklyCount}`,
      computed.actionsSummary ? `Actions summary: ${computed.actionsSummary.summaryText}` : "",
      issueLines ? `Recurring weekly issues:\n${issueLines}` : "",
      weekLines ? `Weekly reports included:\n${weekLines}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  async function draftMonthlyField(
    field: "overview" | "keyIssues" | "prioritiesNextMonth",
    instruction: string
  ) {
    setAiBusyField(field);
    setAiStatus(null);
    const snapshot = snapshotMonthly();
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "Monthly Report",
          fieldName: field,
          promptContext: `${instruction}\n\nExisting text (refine if present):\n${snapshot[field] || "None"}\n\n${buildMonthlyAiContext()}`,
        }),
      });
      const json = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "Could not draft section with AI.");
      setPrevSnapshot(snapshot);
      if (field === "overview") setOverview(json.text);
      if (field === "keyIssues") setKeyIssues(json.text);
      if (field === "prioritiesNextMonth") setPrioritiesNextMonth(json.text);
      setAiStatus({ ok: true, text: `Drafted section with AI (${json.model || "Gemini"}).`, target: field });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Could not draft section with AI.",
        target: field,
      });
    } finally {
      setAiBusyField(null);
    }
  }

  async function draftFullMonthlyWithAi() {
    setDraftingFull(true);
    setAiStatus(null);
    const snapshot = snapshotMonthly();
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_full",
          reportType: "Monthly Report",
          fieldName: "monthlyFullDraft",
          fields: snapshot,
          promptContext: buildMonthlyAiContext(),
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields) throw new Error(json.error || "Could not draft monthly report with AI.");
      setPrevSnapshot(snapshot);
      if (json.fields.overview) setOverview(json.fields.overview);
      if (json.fields.keyIssues) setKeyIssues(json.fields.keyIssues);
      if (json.fields.actionsStatus) setActionsStatus(json.fields.actionsStatus);
      if (json.fields.training) setTraining(json.fields.training);
      if (json.fields.pacingCurriculum) setPacingCurriculum(json.fields.pacingCurriculum);
      if (json.fields.commendations) setCommendations(json.fields.commendations);
      if (json.fields.prioritiesNextMonth) setPrioritiesNextMonth(json.fields.prioritiesNextMonth);
      setAiStatus({
        ok: true,
        text: `Drafted Monthly Report with AI (${json.model || "Gemini"}). Review all sections carefully before submitting.`,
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

  async function polishWithAi() {
    setPolishing(true);
    setAiStatus(null);
    const snapshot = {
      overview,
      keyIssues,
      actionsStatus,
      training,
      pacingCurriculum,
      commendations,
      prioritiesNextMonth,
    };
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "polish",
          reportType: "Monthly Report",
          fields: snapshot,
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields) throw new Error(json.error || "Could not polish monthly report.");
      setPrevSnapshot(snapshot);
      if (json.fields.overview) setOverview(json.fields.overview);
      if (json.fields.keyIssues) setKeyIssues(json.fields.keyIssues);
      if (json.fields.actionsStatus) setActionsStatus(json.fields.actionsStatus);
      if (json.fields.training) setTraining(json.fields.training);
      if (json.fields.pacingCurriculum) setPacingCurriculum(json.fields.pacingCurriculum);
      if (json.fields.commendations) setCommendations(json.fields.commendations);
      if (json.fields.prioritiesNextMonth) setPrioritiesNextMonth(json.fields.prioritiesNextMonth);
      setAiStatus({
        ok: true,
        text: `Polished Monthly Report with AI (${json.model || "Gemini"}).`,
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

  async function submitMonthly(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/reports/monthly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          overview,
          keyIssues,
          actionsStatus,
          training,
          pacingCurriculum,
          commendations,
          prioritiesNextMonth,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save monthly report.");
      setNotice(json.message || "Monthly report saved.");
      try {
        localStorage.removeItem(MONTHLY_DRAFT_KEY);
      } catch {
        // ignore
      }
      await loadMonth(month);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save monthly report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PrintOrientation orientation="portrait" />
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Monthly reports</h1>
            <InfoTip text="Computes monthly totals from observations and weekly reports, clusters recurring themes, and compares against the previous calendar month." />
          </div>
          <p className="text-sm text-[#55536B]">
            Month-end compilation and comparison against {prevMonth || "previous month"}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Report month"
            value={month}
            onChange={(e) => void loadMonth(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          />
          <button
            type="button"
            disabled={pulling || loading}
            onClick={() => void pullMonthlyAnalysis()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3.5 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${pulling ? "animate-spin" : ""}`} strokeWidth={1.75} />
            {pulling ? "Pulling..." : "Pull this month's analysis"}
          </button>
          <button
            type="button"
            onClick={() => printWithTitle(`ELM_QA_Monthly_Report_${month || "Current"}`, "portrait")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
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

      {closureStatus?.isClosed || monthSchoolDays === 0 ? (
        <>
          <SchoolClosedBanner
            status={
              closureStatus?.isClosed
                ? closureStatus
                : {
                    isClosed: true,
                    kind: "holiday",
                    label: "Closed month",
                    title: `Schools closed throughout ${month}`,
                    detail:
                      "No monthly report deadline applies for a fully closed month.",
                    reopensOn: null,
                  }
            }
            context="monthly"
          />
          <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-[#CBD7EB] bg-[#F2F6FC] px-4 py-2 text-xs font-semibold text-[#1B1361]">
            <span>Monthly deadline paused while schools are closed</span>
            <span className="text-[11px] text-[#55536B]">Reminders resume when classes reopen</span>
          </div>
        </>
      ) : (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-[#E9D796] bg-[#FDF8E8] px-4 py-2 text-xs font-semibold text-[#7A5D0B]">
          <span>Monthly submission deadline: 1st of the following month at 2:00 PM EAT</span>
          <span className="text-[11px]">Reminder sent 30 min prior via Bell &amp; Email</span>
        </div>
      )}

      {errorMsg ? (
        <UxErrorBanner
          title="Monthly report needs attention."
          reason={errorMsg}
          nextStep="Review your monthly summary and priority actions below."
        />
      ) : null}

      <PrintLetterhead
        title="QUASO Monthly Quality Assurance Report"
        subtitle={`Comparison against ${prevMonth || "previous month"}`}
        meta={`Month: ${month}`}
      />

      {loading ? (
        <SkeletonCard rows={5} />
      ) : (
        <form
          noValidate
          onSubmit={submitMonthly}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-6"
        >
          {computed ? (
            <div className="grid gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Lessons ({month})</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.lessonsObserved}
                </p>
                <p className="text-[11px] text-[#55536B]">Prev: {computed.prevLessonsObserved}</p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Average score</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.avgScore !== null ? `${computed.avgScore}%` : "—"}
                </p>
                <p className="text-[11px] text-[#55536B]">
                  Prev: {computed.prevAvgScore !== null ? `${computed.prevAvgScore}%` : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Days reported</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.daysReported}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Late buses</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.lateBuses}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Weekly reports</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.weeklyCount}
                </p>
              </div>
            </div>
          ) : null}

          {computed && computed.weeklyBreakdown && computed.weeklyBreakdown.length > 0 ? (
            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 space-y-2 text-xs">
              <p className="font-bold text-[#1B1361]">
                Weekly reports included this month ({computed.weeklyBreakdown.length})
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="text-[#55536B] border-b border-[#E4E6F0]">
                    <tr>
                      <th className="py-1.5 pr-3 text-left font-semibold">Week</th>
                      <th className="py-1.5 px-2 text-left font-semibold">Officer</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Days</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Lessons</th>
                      <th className="py-1.5 pl-2 text-right font-semibold">Average %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6F0]">
                    {computed.weeklyBreakdown.map((w) => (
                      <tr key={w.id}>
                        <td className="py-1.5 pr-3 tabular-nums text-[#55536B]">
                          {formatDateDMY(w.weekStart)} to {formatDateDMY(w.weekEnd)}
                        </td>
                        <td className="py-1.5 px-2 font-medium text-[#18153A]">{w.officerName || "Officer"}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{w.daysReported}</td>
                        <td className="py-1.5 px-2 text-right tabular-nums">{w.lessonsObserved}</td>
                        <td className="py-1.5 pl-2 text-right tabular-nums">
                          {w.avgScore !== null ? `${w.avgScore}%` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 text-xs font-semibold">
              <div className="flex items-center justify-between gap-2">
                <span>Monthly executive overview *</span>
                <button
                  type="button"
                  disabled={aiBusyField === "overview"}
                  onClick={() =>
                    void draftMonthlyField(
                      "overview",
                      "Write a crisp 3-5 sentence British English monthly executive overview strictly using the verified figures, month-on-month comparison, and weekly reports below."
                    )
                  }
                  className="no-print inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                  {aiBusyField === "overview" ? "Drafting..." : "Draft with AI"}
                </button>
              </div>
              <textarea
                rows={4}
                required
                value={overview}
                onChange={(e) => setOverview(e.target.value)}
                placeholder="Headline numbers, multi-week trends, and comparison with the previous month..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
              {aiStatus?.target === "overview" ? <AiActionStatus status={aiStatus} /> : null}
            </div>
            <div className="space-y-1 text-xs font-semibold">
              <div className="flex items-center justify-between gap-2">
                <span>Priorities for next month *</span>
                <button
                  type="button"
                  disabled={aiBusyField === "prioritiesNextMonth"}
                  onClick={() =>
                    void draftMonthlyField(
                      "prioritiesNextMonth",
                      "Draft 4-6 practical, high-impact priorities for next month in British English grounded in the recurring weekly concerns and open/overdue actions below."
                    )
                  }
                  className="no-print inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                  {aiBusyField === "prioritiesNextMonth" ? "Drafting..." : "Draft with AI"}
                </button>
              </div>
              <textarea
                rows={4}
                required
                value={prioritiesNextMonth}
                onChange={(e) => setPrioritiesNextMonth(e.target.value)}
                placeholder="4–6 focused priorities informed by recurring issues and overdue actions..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
              {aiStatus?.target === "prioritiesNextMonth" ? (
                <AiActionStatus status={aiStatus} />
              ) : null}
            </div>
            <div className="space-y-1 text-xs font-semibold">
              <div className="flex items-center justify-between gap-2">
                <span>Main concerns &amp; recurring issues</span>
                <button
                  type="button"
                  disabled={aiBusyField === "keyIssues"}
                  onClick={() =>
                    void draftMonthlyField(
                      "keyIssues",
                      "Synthesise the recurring cross-week concerns into concise British English bullet points based strictly on the weekly issues listed below."
                    )
                  }
                  className="no-print inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                  {aiBusyField === "keyIssues" ? "Drafting..." : "Draft with AI"}
                </button>
              </div>
              <textarea
                rows={3}
                value={keyIssues}
                onChange={(e) => setKeyIssues(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
              {aiStatus?.target === "keyIssues" ? <AiActionStatus status={aiStatus} /> : null}
            </div>
            <label className="space-y-1 text-xs font-semibold">
              Actions &amp; status update
              <textarea
                rows={3}
                value={actionsStatus}
                onChange={(e) => setActionsStatus(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Training &amp; CPD highlights
              <textarea
                rows={2}
                value={training}
                onChange={(e) => setTraining(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Pacing &amp; curriculum
              <textarea
                rows={2}
                value={pacingCurriculum}
                onChange={(e) => setPacingCurriculum(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-sm font-normal"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs font-semibold">
            Commendations
            <textarea
              rows={2}
              value={commendations}
              onChange={(e) => setCommendations(e.target.value)}
              className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-sm font-normal"
            />
          </label>

          <div className="no-print space-y-4 border-t border-[#E4E6F0] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={draftingFull || polishing}
                onClick={() => void draftFullMonthlyWithAi()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {draftingFull ? "Drafting full report..." : "Draft full report with AI"}
              </button>
              <button
                type="button"
                disabled={polishing || draftingFull}
                onClick={() => void polishWithAi()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-2 text-xs font-bold text-[#1B1361] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {polishing ? "Polishing..." : "Polish Full Report with AI"}
              </button>
              {prevSnapshot ? (
                <button
                  type="button"
                  onClick={() => {
                    setOverview(prevSnapshot.overview || "");
                    setKeyIssues(prevSnapshot.keyIssues || "");
                    setActionsStatus(prevSnapshot.actionsStatus || "");
                    setTraining(prevSnapshot.training || "");
                    setPacingCurriculum(prevSnapshot.pacingCurriculum || "");
                    setCommendations(prevSnapshot.commendations || "");
                    setPrioritiesNextMonth(prevSnapshot.prioritiesNextMonth || "");
                    setPrevSnapshot(null);
                    setAiStatus({ ok: true, text: "Reverted last AI edit." });
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Undo AI
                </button>
              ) : null}
            </div>

            <AiActionStatus status={aiStatus} />

            {confirmClear ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#B42318]">
                  Clear all narrative text in this monthly report form?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearMonthlyFields}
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

            {notice ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] px-3 py-2 text-xs font-semibold text-[#24400A]">
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{notice}</span>
              </div>
            ) : null}
            {errorMsg ? (
              <div className="rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] px-3 py-2 text-xs font-semibold text-[#B42318]">
                {errorMsg}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3 pt-1">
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
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50"
              >
                <CalendarRange className="h-4 w-4" strokeWidth={1.75} />
                {submitting ? "Saving..." : "Submit monthly report"}
              </button>
            </div>
          </div>
        </form>
      )}

      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Submitted monthly reports ({reports.length})
            </h2>
            {reports.length > 3 ? (
              <p className="text-xs text-[#55536B]">
                {showAllSubmitted
                  ? `Showing latest ${Math.min(reports.length, 30)} submitted reports.`
                  : `Showing latest 3 of ${reports.length} submitted reports.`}
              </p>
            ) : null}
          </div>
          {reports.length > 3 ? (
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
                  Show all ({Math.min(reports.length, 30)})
                </>
              )}
            </button>
          ) : null}
        </div>
        {reports.length === 0 ? (
          <EmptyState
            title="No monthly reports recorded yet"
            description="Complete the monthly overview above and save."
          />
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#EEEDF7] text-[#1B1361]">
                  <tr>
                    <th className="p-3 text-left">Month</th>
                    <th className="p-3 text-left">Officer</th>
                    <th className="p-3 text-right">Lessons</th>
                    <th className="p-3 text-right">Avg %</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E6F0]">
                  {(showAllSubmitted ? reports.slice(0, 30) : reports.slice(0, 3)).map((r) => (
                    <tr key={r.id}>
                      <td className="p-3 font-semibold tabular-nums">{r.month}</td>
                      <td className="p-3">{r.officerName}</td>
                      <td className="p-3 text-right tabular-nums">{r.lessonsObserved ?? "—"}</td>
                      <td className="p-3 text-right tabular-nums">
                        {r.avgScore !== null ? `${r.avgScore}%` : "—"}
                      </td>
                      <td className="p-3 text-center">
                        <StatusBadge label={r.status || "Submitted"} tone="green" />
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {r.pdfUrl ? <PdfLink href={r.pdfUrl} label="PDF" /> : "D1 saved"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {reports.length > 3 ? (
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
                      Show {Math.min(reports.length, 30) - 3} more submitted reports
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
