"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarRange,
  CheckCircle2,
  Printer,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { printWithTitle } from "@/lib/qa/print";
import {
  EmptyState,
  InfoTip,
  PdfLink,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";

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
  const [submitting, setSubmitting] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [prevSnapshot, setPrevSnapshot] = useState<Record<string, string> | null>(null);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadMonth = useCallback(async (targetMonth?: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = targetMonth ? `?month=${encodeURIComponent(targetMonth)}` : "";
      const res = await fetch(`/api/reports/monthly${qs}`);
      const json = (await res.json()) as {
        month?: string;
        prevMonth?: string;
        computed?: MonthlyComputed;
        reports?: MonthlyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load monthly statistics.");
      if (json.month) setMonth(json.month);
      if (json.prevMonth) setPrevMonth(json.prevMonth);
      if (json.computed) {
        setComputed(json.computed);
        if (json.computed.recurringIssues.length > 0 && !keyIssues) {
          setKeyIssues(
            json.computed.recurringIssues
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
  }, [keyIssues]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  async function polishWithAi() {
    setPolishing(true);
    setErrorMsg("");
    setNotice("");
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
      setNotice(`Polished Monthly Report with AI (${json.model || "Gemini"}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "AI polish failed.");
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

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold">
              Monthly executive overview *
              <textarea
                rows={4}
                required
                value={overview}
                onChange={(e) => setOverview(e.target.value)}
                placeholder="Headline numbers, multi-week trends, and comparison with the previous month..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Priorities for next month *
              <textarea
                rows={4}
                required
                value={prioritiesNextMonth}
                onChange={(e) => setPrioritiesNextMonth(e.target.value)}
                placeholder="4–6 focused priorities informed by recurring issues and overdue actions..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Main concerns &amp; recurring issues
              <textarea
                rows={3}
                value={keyIssues}
                onChange={(e) => setKeyIssues(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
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

          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E6F0] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={polishing}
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
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Undo AI
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50"
            >
              <CalendarRange className="h-4 w-4" strokeWidth={1.75} />
              {submitting ? "Saving..." : "Submit monthly report"}
            </button>
          </div>
        </form>
      )}

      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-serif text-base font-bold text-[#1B1361]">
          Submitted monthly reports ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <EmptyState
            title="No monthly reports recorded yet"
            description="Complete the monthly overview above and save."
          />
        ) : (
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
                {reports.map((r) => (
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
        )}
      </section>
    </div>
  );
}
