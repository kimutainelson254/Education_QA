"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateDMY, formatDateTimeDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Printer,
  Save,
  Sparkles,
} from "lucide-react";
import {
  AiActionStatus,
  InfoTip,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";

interface EmCampusRow {
  campus: string;
  lessons: number;
  avgScorePct: number;
  green: number;
  red: number;
  visits: number;
}

interface EmComputedSummary {
  month: string;
  generatedAt: string;
  kpi: {
    lessonsObserved: number;
    avgScorePct: number | null;
    greenPct: number;
    redFlags: number;
    dailyVisitsCount: number;
    nonObsVisitsCount: number;
    lateBusesTotal: number;
    openActionsCount: number;
    overdueActionsCount: number;
    activeTeachersCount: number;
    teachersObservedCount: number;
  };
  campusObs: EmCampusRow[];
  highlights: string[];
  concerns: string[];
}

export function EmReportWorkspace({ canEdit }: { canEdit: boolean }) {
  const EM_DRAFT_KEY = "quaso_em_draft_v1";
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [summary, setSummary] = useState<EmComputedSummary | null>(null);
  const [storedSource, setStoredSource] = useState<"synced" | "live">("live");
  const [storedUpdatedAt, setStoredUpdatedAt] = useState<string | null>(null);
  const [storedUpdatedBy, setStoredUpdatedBy] = useState<string | null>(null);
  const [payloadText, setPayloadText] = useState("");
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiBrief, setAiBrief] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/department/em-report?month=${encodeURIComponent(targetMonth)}`
      );
      const json = (await res.json()) as {
        month?: string;
        summary?: EmComputedSummary;
        storedSource?: "synced" | "live";
        storedUpdatedAt?: string | null;
        storedUpdatedBy?: string | null;
        storedPayload?: unknown;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Could not load Education Manager report.");
      }
      setSummary(json.summary || null);
      setStoredSource(json.storedSource || "live");
      setStoredUpdatedAt(json.storedUpdatedAt || null);
      setStoredUpdatedBy(json.storedUpdatedBy || null);
      setPayloadText(
        json.storedPayload
          ? JSON.stringify(json.storedPayload, null, 2)
          : json.summary
            ? JSON.stringify(json.summary, null, 2)
            : ""
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load Education Manager report."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(month);
  }, [month, load]);

  function handleSyncLiveJson() {
    if (!summary) return;
    setPayloadText(JSON.stringify(summary, null, 2));
    setNotice("Replaced editor JSON with the live computed monthly summary.");
  }

  async function handleCopyJson() {
    if (!payloadText.trim()) return;
    try {
      await navigator.clipboard.writeText(payloadText);
      setNotice(`Copied ${month} autofill JSON to clipboard.`);
    } catch {
      setErrorMsg("Clipboard access was blocked by the browser. Use Download JSON instead.");
    }
  }

  function handleDownloadJson() {
    if (!payloadText.trim()) return;
    const blob = new Blob([payloadText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qa_em_autofill_${month}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded qa_em_autofill_${month}.json for Playwright autofill.`);
  }

  async function handleSavePayload() {
    if (!canEdit) return;
    setErrorMsg("");
    setNotice("");
    try {
      JSON.parse(payloadText);
    } catch {
      setErrorMsg("Autofill JSON contains a syntax error. Fix it before saving.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/department/em-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, payloadJson: payloadText }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save EM payload.");
      setNotice(json.message || `Saved Education Manager payload for ${month}.`);
      await load(month);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save EM payload.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAiDraft() {
    if (!summary) return;
    setDraftingAi(true);
    setAiStatus(null);
    try {
      const promptContext = [
        `Month: ${summary.month}`,
        `Lessons observed: ${summary.kpi.lessonsObserved}`,
        `Average score: ${summary.kpi.avgScorePct ?? "N/A"}% (${summary.kpi.greenPct}% green, ${summary.kpi.redFlags} red flags)`,
        `Daily visits: ${summary.kpi.dailyVisitsCount}, non-observation visits: ${summary.kpi.nonObsVisitsCount}`,
        `Late buses recorded: ${summary.kpi.lateBusesTotal}`,
        `Actions: ${summary.kpi.openActionsCount} open (${summary.kpi.overdueActionsCount} overdue)`,
        `Highlights: ${summary.highlights.join(" | ") || "None logged"}`,
        `Concerns: ${summary.concerns.join(" | ") || "None logged"}`,
        "Write a concise Education Manager executive briefing in British English with 3 short paragraphs: Academic Performance, Campus Operations, and Priority Follow-up. Do not invent facts or name learners.",
      ].join("\n");

      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "em_report",
          promptContext,
        }),
      });
      const json = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "AI draft request failed.");
      setAiBrief(json.text || "");
      setAiStatus({
        ok: true,
        text: `Generated executive briefing (${json.model || "Gemini"}). Review and edit before sharing.`,
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Could not generate AI briefing.",
      });
    } finally {
      setDraftingAi(false);
    }
  }

  return (
    <div className="space-y-6">
      <PrintOrientation orientation="landscape" />

      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-[family-name:var(--font-literata)] text-2xl font-bold text-[#1B1361]">
            Education Manager Report
          </h1>
          <p className="text-sm text-[#6B7280] mt-0.5">
            Monthly summary metrics, landscape print briefing, and JSON payload for dashboard autofill.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="text-xs font-semibold text-[#374151] flex items-center gap-2">
            <span>Month</span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-lg border border-[#E2E4EB] bg-white px-3 py-1.5 text-sm text-[#1B1361]"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              printWithTitle(
                `ELM_QA_Education_Manager_Report_${summary?.month || month}`,
                "landscape"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E4EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] cursor-pointer"
          >
            <Printer className="h-4 w-4" strokeWidth={1.75} />
            Print landscape A4
          </button>
        </div>
      </div>

      {errorMsg && (
        <UxErrorBanner
          title={errorMsg}
          nextStep="Review the message above or reload the month and try again."
        />
      )}
      {notice && (
        <div className="rounded-xl border border-[#B7E4C7] bg-[#EAF7EF] px-4 py-3 text-sm text-[#1E7E45] flex items-center justify-between gap-3 no-print">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : summary ? (
        <>
          <PrintLetterhead
            title={`Education Manager Monthly Report — ${summary.month}`}
            subtitle="Quality Assurance Monthly Departmental Summary"
            meta={`Generated ${formatDateDMY(summary.generatedAt)}`}
          />

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-4">
              <p className="text-xs font-medium text-[#6B7280]">Lessons Observed</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1B1361]">
                {summary.kpi.lessonsObserved}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                {summary.kpi.teachersObservedCount} of {summary.kpi.activeTeachersCount} active teachers
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-4">
              <p className="text-xs font-medium text-[#6B7280]">Average Observation Score</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1B1361]">
                {summary.kpi.avgScorePct !== null ? `${summary.kpi.avgScorePct}%` : "N/A"}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                {summary.kpi.greenPct}% green · {summary.kpi.redFlags} red flags
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-4">
              <p className="text-xs font-medium text-[#6B7280]">Campus Visits &amp; Buses</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1B1361]">
                {summary.kpi.dailyVisitsCount + summary.kpi.nonObsVisitsCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                {summary.kpi.dailyVisitsCount} obs · {summary.kpi.nonObsVisitsCount} non-obs · {summary.kpi.lateBusesTotal} late buses
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-4">
              <p className="text-xs font-medium text-[#6B7280]">Action Items</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1B1361]">
                {summary.kpi.openActionsCount} open
              </p>
              <p className="mt-1 text-xs text-[#B42318]">
                {summary.kpi.overdueActionsCount} overdue
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E2E4EB] bg-white overflow-hidden print-break-inside">
            <div className="px-5 py-4 border-b border-[#E2E4EB] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361]">
                  Campus Performance Breakdown ({summary.month})
                </h2>
                <InfoTip text="Units follow approved reporting splits, including the three New Hargeisa sections." />
              </div>
              <StatusBadge
                tone={storedSource === "synced" ? "navy" : "neutral"}
                label={storedSource === "synced" ? "Saved EM Payload" : "Live Computed"}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F5F6FA] text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
                  <tr>
                    <th className="px-4 py-3">Campus / Unit</th>
                    <th className="px-4 py-3 text-right">Lessons</th>
                    <th className="px-4 py-3 text-right">Average %</th>
                    <th className="px-4 py-3 text-right">Green (≥85%)</th>
                    <th className="px-4 py-3 text-right">Red (&lt;50%)</th>
                    <th className="px-4 py-3 text-right">Daily Visits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E4EB]">
                  {summary.campusObs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#6B7280]">
                        No observation or daily visit rows recorded for {summary.month}.
                      </td>
                    </tr>
                  ) : (
                    summary.campusObs.map((row) => (
                      <tr key={row.campus} className="hover:bg-[#FAFBFD]">
                        <td className="px-4 py-2.5 font-medium text-[#1B1361]">{row.campus}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{row.lessons}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                          {row.lessons ? `${row.avgScorePct}%` : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-[#1E7E45]">
                          {row.green}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-[#B42318]">
                          {row.red}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{row.visits}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2 print-break-inside">
            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-5">
              <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361] mb-3">
                Monthly Commendations &amp; Strengths
              </h2>
              {summary.highlights.length === 0 ? (
                <p className="text-sm text-[#6B7280]">
                  No monthly commendations logged for {summary.month} yet.
                </p>
              ) : (
                <ul className="space-y-2 text-sm text-[#374151] list-disc pl-5">
                  {summary.highlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-[#E2E4EB] bg-white p-5">
              <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361] mb-3">
                Key Issues &amp; Escalations
              </h2>
              {summary.concerns.length === 0 ? (
                <p className="text-sm text-[#6B7280]">
                  No monthly key issues logged for {summary.month} yet.
                </p>
              ) : (
                <ul className="space-y-2 text-sm text-[#374151] list-disc pl-5">
                  {summary.concerns.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E2E4EB] bg-white p-5 space-y-3 print-break-inside">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361]">
                  Executive Briefing Narrative
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Optional AI-assisted summary locked strictly to computed metrics above.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAiDraft}
                disabled={draftingAi}
                className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#C9A227] bg-[#FDF8E6] px-3.5 py-2 text-xs font-semibold text-[#7A5D00] hover:bg-[#F9EECC] disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                {draftingAi ? "Drafting briefing..." : "Draft AI Executive Briefing"}
              </button>
            </div>
            <textarea
              rows={5}
              value={aiBrief}
              onChange={(e) => setAiBrief(e.target.value)}
              placeholder="Write or draft the executive briefing summary to appear on the printed Education Manager report..."
              className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3.5 py-2.5 text-sm text-[#1B1361]"
            />
            <AiActionStatus status={aiStatus} />
          </section>

          <section className="rounded-2xl border border-[#E2E4EB] bg-white p-5 space-y-4 no-print">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361] flex items-center gap-2">
                  <FileJson className="h-4 w-4 text-[#C9A227]" strokeWidth={1.75} />
                  Autofill JSON Payload (EM Dashboard Integration)
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Compatible with <code className="text-[#1B1361]">dashboard-autofill/autofill.js --hod --month={month}</code> and{" "}
                  <code className="text-[#1B1361]">/api/v1/em-report-payload</code>.
                  {storedUpdatedAt ? ` Last saved ${formatDateTimeDMY(storedUpdatedAt)} by ${storedUpdatedBy || "staff"}.` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncLiveJson}
                  className="rounded-xl border border-[#E2E4EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#F5F6FA] cursor-pointer"
                >
                  Load Live Metrics JSON
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E4EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Copy JSON
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E4EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Download JSON
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleSavePayload}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#281E7E] disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {saving ? "Saving..." : "Save EM Payload"}
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={12}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              readOnly={!canEdit}
              spellCheck={false}
              className="w-full rounded-xl border border-[#E2E4EB] bg-[#F8F9FC] p-3 font-mono text-xs text-[#1B1361]"
            />

            {confirmClear ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#B42318]">
                  Clear the executive briefing draft and reload default payload?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAiBrief("");
                      setAiStatus(null);
                      setConfirmClear(false);
                      try {
                        localStorage.removeItem(EM_DRAFT_KEY);
                      } catch {
                        // ignore
                      }
                      setNotice("Executive briefing cleared.");
                    }}
                    className="rounded-lg bg-[#B42318] px-3 py-1 font-semibold text-white"
                  >
                    Yes, clear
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

            <div className="grid gap-3 sm:grid-cols-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(EM_DRAFT_KEY, JSON.stringify({ aiBrief }));
                    setNotice("Education Manager briefing draft saved on this device.");
                  } catch {
                    setErrorMsg("Could not save briefing draft locally.");
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-4 py-2.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                Save draft
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F1B7B1] bg-white px-4 py-2.5 text-xs font-semibold text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
              >
                Clear
              </button>
              {canEdit ? (
                <button
                  type="button"
                  onClick={handleSavePayload}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" strokeWidth={1.75} />
                  {saving ? "Saving..." : "Submit EM report payload"}
                </button>
              ) : null}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
