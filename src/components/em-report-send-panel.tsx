"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateTimeDMY } from "@/lib/qa/date-format";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Paperclip,
  RefreshCw,
  Send,
  UploadCloud,
} from "lucide-react";
import { StatusBadge } from "./ui/feedback";

interface ElmAttachment {
  id: string;
  name: string;
  size: number;
}

interface RemoteReportStatus {
  configured: boolean;
  me?: { name: string; role: string; unit: string; unitName: string };
  report?: {
    month: string;
    open: boolean;
    closedReason: string;
    due: string | null;
    status: string;
    review: { status?: string; comment?: string } | null;
    attachments: ElmAttachment[];
    savedData?: EmSendPanelDefaults | null;
  };
  error?: string;
}

interface CheckResult {
  ready: boolean;
  missing?: string[];
  unknownKeys?: string[];
}

export interface EmSendPanelDefaults {
  preparedBy?: string;
  overall?: string;
  achievements?: string;
  concerns?: string;
  support?: string;
  bulletin?: string;
}

export function EmReportSendPanel({
  month,
  canEdit,
  defaults,
  aiBrief,
  onNotice,
  onError,
}: {
  month: string;
  canEdit: boolean;
  defaults: EmSendPanelDefaults | null;
  aiBrief: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [remote, setRemote] = useState<RemoteReportStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [edits, setEdits] = useState<EmSendPanelDefaults>({});
  const [attachments, setAttachments] = useState<ElmAttachment[]>([]);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pushedCounts, setPushedCounts] = useState<Record<string, number> | null>(null);

  const saved = remote?.report?.savedData;
  const preparedBy = edits.preparedBy ?? (defaults?.preparedBy || saved?.preparedBy || "");
  const overall = edits.overall ?? (defaults?.overall || saved?.overall || "");
  const achievements = edits.achievements ?? (defaults?.achievements || saved?.achievements || "");
  const concerns = edits.concerns ?? (defaults?.concerns || saved?.concerns || "");
  const support = edits.support ?? (defaults?.support || saved?.support || "");
  const bulletin = edits.bulletin ?? (defaults?.bulletin || saved?.bulletin || "");

  const fetchStatus = useCallback(async (targetMonth: string) => {
    const res = await fetch(`/api/department/em-report/send?month=${encodeURIComponent(targetMonth)}`);
    const json = (await res.json()) as RemoteReportStatus;
    setRemote(json);
    if (Array.isArray(json.report?.attachments)) {
      setAttachments(json.report.attachments);
    }
    return json;
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/department/em-report/send?month=${encodeURIComponent(month)}`)
      .then((res) => res.json() as Promise<RemoteReportStatus>)
      .then((json) => {
        if (!active) return;
        setRemote(json);
        setAttachments(
          Array.isArray(json.report?.attachments) ? json.report.attachments : []
        );
      })
      .catch((err) => {
        if (!active) return;
        setRemote({
          configured: true,
          error: err instanceof Error ? err.message : "Could not check ELM Dashboard status.",
        });
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [month]);

  async function handleRefreshStatus() {
    setLoadingStatus(true);
    onError("");
    try {
      await fetchStatus(month);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not refresh ELM Dashboard status.");
    } finally {
      setLoadingStatus(false);
    }
  }

  async function handlePdfUpload(file: File | undefined) {
    if (!file || !canEdit) return;
    onError("");
    onNotice("");
    setUploadingPdf(true);
    try {
      const form = new FormData();
      form.append("month", month);
      form.append("file", file);
      const res = await fetch("/api/department/em-report/send", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        attachments?: ElmAttachment[];
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "PDF upload failed.");
      if (Array.isArray(json.attachments)) setAttachments(json.attachments);
      onNotice(json.message || `Uploaded ${file.name}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "PDF upload failed.");
    } finally {
      setUploadingPdf(false);
    }
  }

  async function handlePushDraft() {
    if (!canEdit) return;
    onError("");
    onNotice("");
    setConfirmSubmit(false);
    setPushing(true);
    try {
      const res = await fetch("/api/department/em-report/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "push_draft",
          month,
          overrides: {
            preparedBy,
            overall,
            achievements,
            concerns,
            support,
            bulletin,
            attachments,
          },
        }),
      });
      const json = (await res.json()) as {
        check?: CheckResult;
        warnings?: string[];
        counts?: Record<string, number>;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not push draft to ELM Dashboard.");
      setCheckResult(json.check || null);
      setWarnings(Array.isArray(json.warnings) ? json.warnings : []);
      setPushedCounts(json.counts || null);
      onNotice(json.message || `Saved draft for ${month} on ELM Dashboard.`);
      await fetchStatus(month);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not push draft to ELM Dashboard.");
    } finally {
      setPushing(false);
    }
  }

  async function handleSubmitReport() {
    if (!canEdit) return;
    onError("");
    onNotice("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/department/em-report/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", month }),
      });
      const json = (await res.json()) as {
        check?: CheckResult;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        if (json.check) setCheckResult(json.check);
        throw new Error(json.error || "Could not submit report.");
      }
      setConfirmSubmit(false);
      onNotice(json.message || `Submitted ${month} IQA report to the Education Manager.`);
      await fetchStatus(month);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setSubmitting(false);
    }
  }

  const isOpen = Boolean(remote?.report?.open);
  const review = remote?.report?.review;

  return (
    <section className="rounded-2xl border border-[#C9A227]/40 bg-white p-5 space-y-4 no-print">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361] flex items-center gap-2">
            <Send className="h-4 w-4 text-[#C9A227]" strokeWidth={1.75} aria-hidden="true" />
            Send to Education Manager Dashboard ({month})
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Pushes all QUASO metrics, visits, observations, curriculum checks, action plans, challenges, and next-month plans directly to{" "}
            <code className="text-[#1B1361]">emdashboard.elmschools.online</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshStatus}
          disabled={loadingStatus}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E4EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingStatus ? "animate-spin" : ""}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {loadingStatus ? "Checking…" : "Refresh ELM status"}
        </button>
      </div>

      {/* Live Connection & Window Status */}
      <div
        aria-live="polite"
        className="rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] p-3.5 flex flex-wrap items-center justify-between gap-3"
      >
        {loadingStatus && !remote ? (
          <span className="text-xs text-[#6B7280]">Checking Education Manager Dashboard status…</span>
        ) : remote?.error ? (
          <span className="text-xs text-[#B42318] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {remote.error}
          </span>
        ) : remote?.report ? (
          <>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={remote.report.open ? "green" : "amber"}
                  label={remote.report.open ? `Window Open (${remote.report.month})` : `Window Closed (${remote.report.month})`}
                />
                {remote.report.status ? (
                  <StatusBadge
                    tone={remote.report.status === "Submitted" ? "navy" : "neutral"}
                    label={`EM Status: ${remote.report.status}`}
                  />
                ) : null}
                {remote.me?.unit ? (
                  <span className="text-xs text-[#55536B]">
                    Authenticated as <strong>{remote.me.name}</strong> ({remote.me.unitName || remote.me.unit})
                  </span>
                ) : null}
              </div>
              {!remote.report.open && remote.report.closedReason ? (
                <p className="text-xs text-[#92400E]">{remote.report.closedReason}</p>
              ) : remote.report.due ? (
                <p className="text-xs text-[#6B7280]">
                  Department deadline: {formatDateTimeDMY(remote.report.due)}
                </p>
              ) : null}
              {review?.status ? (
                <p className="text-xs text-[#1B1361]">
                  <strong>Education Manager review ({review.status}):</strong>{" "}
                  {review.comment || "No comment left."}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {/* Narrative & Status Fields Required/Used by Submission */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label htmlFor="elm_prepared_by" className="block text-xs font-semibold text-[#374151] mb-1">
            Prepared by (Required)
          </label>
          <input
            id="elm_prepared_by"
            name="preparedBy"
            type="text"
            autoComplete="off"
            value={preparedBy}
            readOnly={!canEdit}
            onChange={(e) => setEdits((p) => ({ ...p, preparedBy: e.target.value }))}
            placeholder="Head of Department name…"
            className="w-full rounded-lg border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          />
        </div>
        <div>
          <label htmlFor="elm_overall" className="block text-xs font-semibold text-[#374151] mb-1">
            Overall department status (Required)
          </label>
          <select
            id="elm_overall"
            name="overall"
            value={overall}
            disabled={!canEdit}
            onChange={(e) => setEdits((p) => ({ ...p, overall: e.target.value }))}
            className="w-full rounded-lg border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          >
            <option value="">Auto-compute from thresholds</option>
            <option value="Green">Green</option>
            <option value="Amber">Amber</option>
            <option value="Red">Red</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label htmlFor="elm_achievements" className="text-xs font-semibold text-[#374151]">
              Top achievements this month (Required)
            </label>
            {aiBrief.trim() && canEdit ? (
              <button
                type="button"
                onClick={() => setEdits((p) => ({ ...p, achievements: aiBrief.trim() }))}
                className="text-[11px] font-semibold text-[#7A5D00] hover:underline cursor-pointer"
              >
                Use Executive Briefing above
              </button>
            ) : null}
          </div>
          <textarea
            id="elm_achievements"
            rows={3}
            value={achievements}
            readOnly={!canEdit}
            onChange={(e) => setEdits((p) => ({ ...p, achievements: e.target.value }))}
            placeholder="Summarize top achievements this month (automatically pulled from compiled monthly summary / commendations if saved)…"
            className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="elm_concerns" className="block text-xs font-semibold text-[#374151] mb-1">
              Top concerns this month
            </label>
            <textarea
              id="elm_concerns"
              rows={2}
              value={concerns}
              readOnly={!canEdit}
              onChange={(e) => setEdits((p) => ({ ...p, concerns: e.target.value }))}
              placeholder="Key concerns or escalations…"
              className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            />
          </div>
          <div>
            <label htmlFor="elm_support" className="block text-xs font-semibold text-[#374151] mb-1">
              Decision or support needed from Education Manager
            </label>
            <textarea
              id="elm_support"
              rows={2}
              value={support}
              readOnly={!canEdit}
              onChange={(e) => setEdits((p) => ({ ...p, support: e.target.value }))}
              placeholder="Decisions or resources requested…"
              className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="elm_bulletin" className="block text-xs font-semibold text-[#374151] mb-1">
            Highlights for the Education Bulletin (optional)
          </label>
          <textarea
            id="elm_bulletin"
            rows={2}
            value={bulletin}
            readOnly={!canEdit}
            onChange={(e) => setEdits((p) => ({ ...p, bulletin: e.target.value }))}
            placeholder="Optional Quality Assurance highlights for the network bulletin…"
            className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-xs text-[#1B1361] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          />
        </div>
      </div>

      {/* PDF Attachment Upload */}
      <div className="rounded-xl border border-dashed border-[#D4D6E4] bg-[#FAFBFD] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[#374151] flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-[#55536B]" strokeWidth={1.75} aria-hidden="true" />
            <span>
              <strong>PDF Attachments</strong> (optional, up to 10&nbsp;MB each)
            </span>
          </div>
          {canEdit && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E4EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#F5F6FA] focus-within:ring-2 focus-within:ring-[#C9A227] cursor-pointer">
              <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {uploadingPdf ? "Uploading PDF…" : "Attach PDF"}
              <input
                type="file"
                accept=".pdf,application/pdf"
                disabled={!isOpen || uploadingPdf}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void handlePdfUpload(file);
                }}
              />
            </label>
          )}
        </div>
        {attachments.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {attachments.map((att) => (
              <li
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E4EB] bg-white px-2.5 py-1 text-xs text-[#1B1361]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#1E7E45]" strokeWidth={1.75} aria-hidden="true" />
                <span>{att.name}</span>
                <span className="text-[#6B7280] tabular-nums">({Math.round(att.size / 1024)}&nbsp;KB)</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[#6B7280]">No PDF attached on the ELM Dashboard for this month yet.</p>
        )}
      </div>

      {/* Readiness / Check Result */}
      {checkResult ? (
        <div
          aria-live="polite"
          className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
            checkResult.ready
              ? "border-[#B7E4C7] bg-[#EAF7EF] text-[#145A32]"
              : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
          }`}
        >
          <p className="font-semibold flex items-center gap-2">
            {checkResult.ready ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                Readiness check passed — report is complete and ready to submit.
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                Draft saved, but still missing required items before submission:
              </>
            )}
          </p>
          {Array.isArray(checkResult.missing) && checkResult.missing.length > 0 ? (
            <ul className="list-disc pl-5 space-y-0.5">
              {checkResult.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
          {Array.isArray(checkResult.unknownKeys) && checkResult.unknownKeys.length > 0 ? (
            <p className="text-[#B42318]">
              Unknown keys flagged: {checkResult.unknownKeys.join(", ")}
            </p>
          ) : null}
          {pushedCounts ? (
            <p className="text-[11px] opacity-90 tabular-nums">
              Synced: {pushedCounts.visits ?? 0} visits · {pushedCounts.observations ?? 0} obs campuses ·{" "}
              {pushedCounts.curriculum ?? 0} curriculum · {pushedCounts.actionPlan ?? 0} action plan rows ·{" "}
              {pushedCounts.challenges ?? 0} challenges · {pushedCounts.plan ?? 0} plan rows.
            </p>
          ) : null}
          {warnings.length > 0 ? (
            <ul className="list-disc pl-5 text-[11px] text-[#55536B]">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* Inline Submit Confirmation */}
      {confirmSubmit ? (
        <div className="rounded-xl border border-[#C9A227] bg-[#FDF8E6] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[#1B1361]">
            Submit the {month} IQA Monthly Report to the Education Manager now?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSubmitReport}
              disabled={submitting}
              className="rounded-xl bg-[#8BBD42] px-4 py-1.5 font-extrabold text-[#24400A] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Submitting…" : "Yes, submit report"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmSubmit(false)}
              disabled={submitting}
              className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-semibold text-[#55536B] hover:bg-[#F5F6FA] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Primary Action Bar */}
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={handlePushDraft}
            disabled={!isOpen || pushing || submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B1361] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#281E7E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] disabled:opacity-50 cursor-pointer"
          >
            <UploadCloud className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {pushing ? "Pushing draft…" : "Push Draft & Check Readiness"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmSubmit(true)}
            disabled={!isOpen || !checkResult?.ready || pushing || submitting}
            title={
              !isOpen
                ? "Reporting window is closed"
                : !checkResult?.ready
                  ? "Run Push Draft & Check Readiness first"
                  : "Submit report to Education Manager"
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Submit to Education Manager
          </button>
        </div>
      ) : null}
    </section>
  );
}
