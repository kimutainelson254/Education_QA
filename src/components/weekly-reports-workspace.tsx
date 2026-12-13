"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import {
  CalendarCheck,
  CheckCircle2,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import {
  EmptyState,
  InfoTip,
  PdfLink,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  ToastBanner,
  UxErrorBanner,
} from "./ui/feedback";

const WEEKLY_DRAFT_KEY = "quaso_weekly_draft_v1";

interface NewActionDraft {
  category: string;
  campus: string;
  issueTitle: string;
  issue: string;
  actionPlan: string;
  priority: "Low" | "Medium" | "High";
  safeguarding: boolean;
}

interface WeeklyReportRow {
  id: string;
  weekStart: string | null;
  weekEnd: string | null;
  officerName: string | null;
  lessonsObserved: number | null;
  avgScorePct: number | null;
  daysReported: number | null;
  status: string | null;
  reportMode: string | null;
  pdfUrl: string | null;
}

interface DailyNoteItem {
  date: string | null;
  campus: string | null;
  isNonObs: boolean;
  notes: string;
  redFlags: string;
  greenFlags: string;
}

export function WeeklyReportsWorkspace() {
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [campuses, setCampuses] = useState<string[]>([]);
  const [reportMode, setReportMode] = useState<"standard" | "non_obs">("standard");
  const [computed, setComputed] = useState<{
    lessonsObserved: number;
    avgScorePct: number | null;
    lateBuses: number;
    daysReported: number;
    actionsClosed: number;
    autoNonObsOnly: boolean;
    dailyNotes: DailyNoteItem[];
  } | null>(null);
  const [reports, setReports] = useState<WeeklyReportRow[]>([]);

  const [operationalOverview, setOperationalOverview] = useState("");
  const [systemicWeaknesses, setSystemicWeaknesses] = useState("");
  const [trainingConducted, setTrainingConducted] = useState("");
  const [pacingCurriculum, setPacingCurriculum] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [commendations, setCommendations] = useState("");
  const [redFlags, setRedFlags] = useState("");
  const [greenFlags, setGreenFlags] = useState("");
  const [newActions, setNewActions] = useState<NewActionDraft[]>([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadWeek = useCallback(async (targetStart?: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = targetStart ? `?weekStart=${encodeURIComponent(targetStart)}` : "";
      const res = await fetch(`/api/reports/weekly${qs}`);
      const json = (await res.json()) as {
        weekStart?: string;
        weekEnd?: string;
        categories?: string[];
        campuses?: string[];
        computed?: NonNullable<typeof computed>;
        reports?: WeeklyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load weekly data.");
      if (json.weekStart) setWeekStart(json.weekStart);
      if (json.weekEnd) setWeekEnd(json.weekEnd);
      if (json.categories) setCategories(json.categories);
      if (json.campuses) setCampuses(json.campuses);
      if (json.computed) {
        setComputed(json.computed);
        setReportMode(json.computed.autoNonObsOnly ? "non_obs" : "standard");
        const reds = json.computed.dailyNotes
          .map((d) => d.redFlags)
          .filter(Boolean)
          .join("\n");
        const greens = json.computed.dailyNotes
          .map((d) => d.greenFlags)
          .filter(Boolean)
          .join("\n");
        if (reds) setRedFlags(reds);
        if (greens) setGreenFlags(greens);
      }
      setReports(json.reports || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load weekly data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  // Restore offline Weekly draft if present
  useEffect(() => {
    try {
      const raw = localStorage.getItem(WEEKLY_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, string>;
      if (d.operationalOverview) setOperationalOverview(d.operationalOverview);
      if (d.systemicWeaknesses) setSystemicWeaknesses(d.systemicWeaknesses);
      if (d.trainingConducted) setTrainingConducted(d.trainingConducted);
      if (d.pacingCurriculum) setPacingCurriculum(d.pacingCurriculum);
      if (d.recommendations) setRecommendations(d.recommendations);
      if (d.commendations) setCommendations(d.commendations);
    } catch {
      // ignore invalid stored draft
    }
  }, []);

  // Persist Weekly narrative draft locally while typing
  useEffect(() => {
    try {
      const payload = {
        operationalOverview,
        systemicWeaknesses,
        trainingConducted,
        pacingCurriculum,
        recommendations,
        commendations,
      };
      if (Object.values(payload).some((v) => v.trim().length > 0)) {
        localStorage.setItem(WEEKLY_DRAFT_KEY, JSON.stringify(payload));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [
    operationalOverview,
    systemicWeaknesses,
    trainingConducted,
    pacingCurriculum,
    recommendations,
    commendations,
  ]);

  function addActionDraft() {
    setNewActions((prev) => [
      ...prev,
      {
        category: categories[0] || "Academic Standards",
        campus: campuses[0] || "",
        issueTitle: "",
        issue: "",
        actionPlan: "",
        priority: "Medium",
        safeguarding: false,
      },
    ]);
  }

  async function submitWeekly(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/reports/weekly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart,
          reportMode,
          operationalOverview,
          systemicWeaknesses,
          trainingConducted,
          pacingCurriculum,
          recommendations,
          commendations,
          redFlags,
          greenFlags,
          newActions,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not submit weekly report.");
      setNotice(json.message || "Weekly report saved.");
      try {
        localStorage.removeItem(WEEKLY_DRAFT_KEY);
      } catch {
        // ignore
      }
      setNewActions([]);
      await loadWeek(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit weekly report.");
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
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Weekly reports</h1>
            <InfoTip text="Auto-switches to Non-Observation Executive Summary when a week only has non-observation visits, keeping 0% observation figures out of the summary." />
          </div>
          <p className="text-sm text-[#55536B]">
            Saturday–Wednesday school week compilation from your daily visits and classroom observations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Week start date"
            value={weekStart}
            onChange={(e) => void loadWeek(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          />
          <button
            type="button"
            onClick={() =>
              printWithTitle(
                weekStart && weekEnd
                  ? `ELM_QA_Weekly_Report_${formatDateDMY(weekStart).replace(/\//g, "-")}_to_${formatDateDMY(weekEnd).replace(/\//g, "-")}`
                  : "ELM_QA_Weekly_Report",
                "portrait"
              )
            }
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
          title="Weekly report needs attention."
          reason={errorMsg}
          nextStep="Review the required sections below and submit again."
        />
      ) : null}

      <PrintLetterhead
        title="QUASO Weekly Quality Assurance Report"
        subtitle={
          reportMode === "non_obs"
            ? "Non-Observation Week Summary"
            : "Weekly Observations & Campus Summary"
        }
        meta={`Period: ${formatDateDMY(weekStart)} – ${formatDateDMY(weekEnd)}`}
      />

      {loading ? (
        <SkeletonCard rows={6} />
      ) : (
        <form
          onSubmit={submitWeekly}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-6"
        >
          {/* Computed period stats strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E6F0] pb-4">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Period: {formatDateDMY(weekStart)} to {formatDateDMY(weekEnd)}
              </h2>
              <p className="text-xs text-[#55536B]">
                {reportMode === "non_obs"
                  ? "Compiled in Non-Observation Week mode (only non-observation notes collected)."
                  : "Metrics compiled automatically from D1 observations and daily reports."}
              </p>
            </div>
            <div className="no-print inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setReportMode("standard")}
                className={`rounded-lg px-3 py-1 ${
                  reportMode === "standard" ? "bg-[#1B1361] text-white" : "text-[#55536B]"
                }`}
              >
                Standard week
              </button>
              <button
                type="button"
                onClick={() => setReportMode("non_obs")}
                className={`rounded-lg px-3 py-1 ${
                  reportMode === "non_obs" ? "bg-[#C9A227] text-[#1B1361]" : "text-[#55536B]"
                }`}
              >
                Non-observation only
              </button>
            </div>
          </div>

          {computed ? (
            <div className="grid gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Days reported</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.daysReported}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Lessons observed</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {reportMode === "non_obs" ? "—" : computed.lessonsObserved}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Average score</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {reportMode === "non_obs" || computed.avgScorePct === null
                    ? "—"
                    : `${computed.avgScorePct}%`}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Late buses</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {reportMode === "non_obs" ? "—" : computed.lateBuses}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Actions closed</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
                  {computed.actionsClosed}
                </p>
              </div>
            </div>
          ) : null}

          {computed && computed.dailyNotes.length > 0 ? (
            <div className="no-print rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 space-y-2 text-xs">
              <p className="font-bold text-[#1B1361]">
                Daily visit notes in this week ({computed.dailyNotes.length})
              </p>
              {computed.dailyNotes.map((dn, idx) => (
                <div key={idx} className="border-t border-[#E4E6F0] pt-2">
                  <span className="font-semibold text-[#18153A]">
                    {dn.date} · {dn.campus}
                  </span>{" "}
                  — <span className="text-[#55536B]">{dn.notes || "No general notes"}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold">
              Executive operational overview *
              <textarea
                rows={4}
                required
                value={operationalOverview}
                onChange={(e) => setOperationalOverview(e.target.value)}
                placeholder="Summarise campuses visited, lesson targets, and core operational takeaways..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Strategic recommendations *
              <textarea
                rows={4}
                required
                value={recommendations}
                onChange={(e) => setRecommendations(e.target.value)}
                placeholder="Clear practical follow-ups for next week..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
          </div>

          {reportMode === "standard" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">
                Systemic weaknesses
                <textarea
                  rows={3}
                  value={systemicWeaknesses}
                  onChange={(e) => setSystemicWeaknesses(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Appreciations &amp; commendations
                <textarea
                  rows={3}
                  value={commendations}
                  onChange={(e) => setCommendations(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Training conducted
                <textarea
                  rows={2}
                  value={trainingConducted}
                  onChange={(e) => setTrainingConducted(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Pacing &amp; curriculum coverage
                <textarea
                  rows={2}
                  value={pacingCurriculum}
                  onChange={(e) => setPacingCurriculum(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-sm font-normal"
                />
              </label>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-[#B42318]">
              Weekly red flags
              <textarea
                rows={2}
                value={redFlags}
                onChange={(e) => setRedFlags(e.target.value)}
                className="w-full rounded-xl border border-[#F1B7B1] p-2.5 text-sm font-normal text-[#18153A]"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#24400A]">
              Weekly green flags
              <textarea
                rows={2}
                value={greenFlags}
                onChange={(e) => setGreenFlags(e.target.value)}
                className="w-full rounded-xl border border-[#CFE5AE] p-2.5 text-sm font-normal text-[#18153A]"
              />
            </label>
          </div>

          {/* Add Departmental Action Items */}
          <div className="no-print space-y-3 border-t border-[#E4E6F0] pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-sm font-bold text-[#1B1361]">
                  Action items raised this week ({newActions.length})
                </h3>
                <p className="text-xs text-[#55536B]">
                  Logged directly into the Action Tracker across the 4 QA categories.
                </p>
              </div>
              <button
                type="button"
                onClick={addActionDraft}
                className="inline-flex items-center gap-1 rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                Add action item
              </button>
            </div>

            {newActions.map((act, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 space-y-3 text-xs"
              >
                <div className="grid gap-3 sm:grid-cols-4">
                  <select
                    value={act.category}
                    onChange={(e) => {
                      const next = [...newActions];
                      next[idx] = { ...act, category: e.target.value };
                      setNewActions(next);
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5 font-semibold"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={act.campus}
                    onChange={(e) => {
                      const next = [...newActions];
                      next[idx] = { ...act, campus: e.target.value };
                      setNewActions(next);
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                  >
                    <option value="">All / general</option>
                    {campuses.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={act.priority}
                    onChange={(e) => {
                      const next = [...newActions];
                      next[idx] = {
                        ...act,
                        priority: e.target.value as "Low" | "Medium" | "High",
                      };
                      setNewActions(next);
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                  >
                    <option value="High">High priority</option>
                    <option value="Medium">Medium priority</option>
                    <option value="Low">Low priority</option>
                  </select>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 font-semibold text-[#B42318]">
                      <input
                        type="checkbox"
                        checked={act.safeguarding}
                        onChange={(e) => {
                          const next = [...newActions];
                          next[idx] = { ...act, safeguarding: e.target.checked };
                          setNewActions(next);
                        }}
                      />
                      Safeguarding
                    </label>
                    <button
                      type="button"
                      aria-label="Remove action draft"
                      onClick={() => setNewActions((p) => p.filter((_, i) => i !== idx))}
                      className="rounded-lg p-1 text-[#B42318] hover:bg-[#FDECEA]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Issue description *"
                    value={act.issue}
                    onChange={(e) => {
                      const next = [...newActions];
                      next[idx] = { ...act, issue: e.target.value };
                      setNewActions(next);
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Planned action / follow-up *"
                    value={act.actionPlan}
                    onChange={(e) => {
                      const next = [...newActions];
                      next[idx] = { ...act, actionPlan: e.target.value };
                      setNewActions(next);
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="no-print flex justify-end border-t border-[#E4E6F0] pt-4">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B1361] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              <CalendarCheck className="h-4 w-4" strokeWidth={1.75} />
              {submitting ? "Saving weekly report..." : "Submit weekly report"}
            </button>
          </div>
        </form>
      )}

      {/* Historical Weekly Reports Table */}
      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-serif text-base font-bold text-[#1B1361]">
          Submitted weekly reports ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <EmptyState
            title="No weekly reports yet"
            description="Complete the form above to file this week's compilation."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#EEEDF7] text-[#1B1361]">
                <tr>
                  <th className="p-3 text-left">Week</th>
                  <th className="p-3 text-left">Officer</th>
                  <th className="p-3 text-right">Days</th>
                  <th className="p-3 text-right">Lessons</th>
                  <th className="p-3 text-right">Avg %</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E6F0]">
                {reports.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F6F7FB]">
                    <td className="p-3 tabular-nums whitespace-nowrap text-[#55536B]">
                      {formatDateDMY(r.weekStart)} to {formatDateDMY(r.weekEnd)}
                    </td>
                    <td className="p-3 font-semibold text-[#18153A]">{r.officerName}</td>
                    <td className="p-3 text-right tabular-nums">{r.daysReported ?? "—"}</td>
                    <td className="p-3 text-right tabular-nums">
                      {r.reportMode === "non_obs" ? "—" : (r.lessonsObserved ?? "—")}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {r.avgScorePct !== null ? `${r.avgScorePct}%` : "—"}
                    </td>
                    <td className="p-3 text-center">
                      <StatusBadge
                        label={r.status || "Submitted"}
                        tone={r.status === "Late" ? "amber" : "green"}
                      />
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {r.pdfUrl ? (
                        <PdfLink href={r.pdfUrl} label="PDF" />
                      ) : (
                        <span className="text-[#55536B]">D1 saved</span>
                      )}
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
