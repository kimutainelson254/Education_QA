"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import type { TeachingTrack } from "@/lib/qa/rules";
import { EmptyState, InfoTip, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface ReviewTeacherRow {
  id: string;
  name: string;
  campus: string;
  section: string;
  status: "Active" | "Left";
  source: "D1" | "Legacy";
  track: TeachingTrack | null;
  trackSource: "Manual" | "Auto" | "Unassigned";
  observedSubjectsSummary: string;
  needsTwoNameCleanup: boolean;
  twoNameHint: string | null;
  observationsCount: number;
  latestDate: string | null;
  dateAdded: string | null;
  dateLeft: string | null;
}

interface ReviewApiPayload {
  isCampusLeader: boolean;
  campusScope: string;
  readOnlyPreview: boolean;
  canReviewMutate: boolean;
  trackSummary: {
    english: number;
    arabic: number;
    somali: number;
    unassigned: number;
  };
  reviewStatus: {
    neverReviewed: boolean;
    due: boolean;
    daysSinceReview: number | null;
    daysUntilNextReview: number;
    lastReviewedAt: string | null;
    nextDueDateIso: string | null;
  };
  lastReviewedBy: string | null;
  allowedCampuses: Array<{ name: string; sections: string[] }>;
  sections: string[];
  teachers: ReviewTeacherRow[];
  error?: string;
}

const TRACK_LABELS: Record<TeachingTrack, string> = {
  English: "English Medium",
  Arabic: "Arabic (Arabic/Tafsir/Quran)",
  Somali: "Somali (Somali Language)",
};

/**
 * Campus-scoped Teacher Review workspace for Principals & Headteachers.
 * Auto-arranges teachers from historical observations into English Medium,
 * Arabic (Arabic/Tafsir/Quran), or Somali (Somali Language) and lets
 * Headteachers edit any placement, remove leavers, and add new hires.
 */
export function CampusTeacherReview() {
  const [data, setData] = useState<ReviewApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [tabFilter, setTabFilter] = useState<"Active" | "NeedsTrack" | "Left" | "Cleanup">("Active");
  const [sectionFilter, setSectionFilter] = useState("");
  const [trackFilter, setTrackFilter] = useState<"" | TeachingTrack | "unassigned">("");
  const [q, setQ] = useState("");

  const [newName, setNewName] = useState("");
  const [newCampus, setNewCampus] = useState("");
  const [newSection, setNewSection] = useState("");
  const [newTrack, setNewTrack] = useState<TeachingTrack>("English");

  const [renamingRow, setRenamingRow] = useState<ReviewTeacherRow | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [manageOpen, setManageOpen] = useState(false);
  const [manageQuery, setManageQuery] = useState("");
  const [manageConfirmRow, setManageConfirmRow] = useState<ReviewTeacherRow | null>(null);

  const [addedThisSession, setAddedThisSession] = useState(0);
  const [leftThisSession, setLeftThisSession] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/teachers/review");
      const json = (await res.json()) as ReviewApiPayload;
      if (!res.ok) throw new Error(json.error || "Could not load campus teacher roster.");
      setData(json);
      if (json.allowedCampuses.length > 0) {
        setNewCampus((prev) => prev || json.allowedCampuses[0].name);
        setNewSection((prev) => prev || json.allowedCampuses[0].sections[0] || json.sections[0] || "");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load campus teacher roster.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const activeCampusObj = useMemo(() => {
    if (!data) return null;
    return data.allowedCampuses.find((c) => c.name === newCampus) || data.allowedCampuses[0] || null;
  }, [data, newCampus]);

  const availableSections = useMemo(() => {
    if (!data) return [];
    if (activeCampusObj?.sections?.length) return activeCampusObj.sections;
    return data.sections;
  }, [data, activeCampusObj]);

  const counts = useMemo(() => {
    const rows = data?.teachers || [];
    return {
      active: rows.filter((r) => r.status === "Active").length,
      needsTrack: rows.filter((r) => r.status === "Active" && !r.track).length,
      left: rows.filter((r) => r.status === "Left").length,
      cleanup: rows.filter((r) => r.status === "Active" && r.needsTwoNameCleanup).length,
    };
  }, [data]);

  const filtered = useMemo(() => {
    const rows = data?.teachers || [];
    const ql = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (tabFilter === "Active" && r.status !== "Active") return false;
      if (tabFilter === "NeedsTrack" && (r.status !== "Active" || Boolean(r.track))) return false;
      if (tabFilter === "Left" && r.status !== "Left") return false;
      if (tabFilter === "Cleanup" && (r.status !== "Active" || !r.needsTwoNameCleanup)) return false;
      if (sectionFilter && r.section !== sectionFilter) return false;
      if (trackFilter) {
        if (trackFilter === "unassigned" && r.track) return false;
        if (trackFilter !== "unassigned" && r.track !== trackFilter) return false;
      }
      if (
        ql &&
        !r.name.toLowerCase().includes(ql) &&
        !r.section.toLowerCase().includes(ql) &&
        !r.observedSubjectsSummary.toLowerCase().includes(ql)
      ) {
        return false;
      }
      return true;
    });
  }, [data, tabFilter, sectionFilter, trackFilter, q]);

  async function runAction(payload: Record<string, unknown>, onSuccess?: () => void) {
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/teachers/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not update teacher roster.");
      setNotice(json.message || "Teacher roster updated.");
      onSuccess?.();
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update teacher roster.");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <SkeletonCard rows={5} />;
  if (!data) return <UxErrorBanner title="Teacher review unavailable" reason={errorMsg || "Unable to load."} />;

  const { reviewStatus, canReviewMutate, readOnlyPreview, trackSummary } = data;
  const distinctSections = Array.from(new Set(data.teachers.map((t) => t.section))).sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Review campus teachers
            </h1>
            <InfoTip text="Place teachers in English Medium (observed by Headteachers/Principals & English QUASO), Arabic (Arabic Language/Tafsir/Quran, observed by Arabic QUASO), or Somali (observed by Somali QUASO). Past observations pre-fill tracks automatically, and you can edit any teacher's placement." />
          </div>
          <p className="text-sm text-[#55536B]">
            {data.campusScope || "Assigned campus"} · {counts.active} active · {counts.left} left
            {counts.cleanup > 0 ? ` · ${counts.cleanup} need full two-name cleanup` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReviewMutate ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setManageConfirmRow(null);
                setManageQuery("");
                setManageOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              Manage teachers
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy || !canReviewMutate}
            onClick={() =>
              void runAction({
                action: "confirm_review",
                addedCount: addedThisSession,
                leftCount: leftThisSession,
              })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B1361] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4 text-[#8BBD42]" strokeWidth={2} />
            Confirm roster is up to date
          </button>
        </div>
      </div>

      {/* Track distribution summary */}
      <div className="grid gap-3 sm:grid-cols-4 text-xs">
        <div className="rounded-2xl border border-[#D4D6E4] bg-white p-3.5 shadow-sm">
          <p className="font-bold text-[#1B1361]">English Medium</p>
          <p className="mt-1 font-serif text-xl font-bold text-[#1B1361] tabular-nums">
            {trackSummary.english}
          </p>
          <p className="text-[11px] text-[#55536B]">Headteachers, Principals &amp; English QUASO</p>
        </div>
        <div className="rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2]/50 p-3.5 shadow-sm">
          <p className="font-bold text-[#24400A]">Arabic</p>
          <p className="mt-1 font-serif text-xl font-bold text-[#24400A] tabular-nums">
            {trackSummary.arabic}
          </p>
          <p className="text-[11px] text-[#55536B]">Arabic Language, Tafsir &amp; Quran (Arabic QUASO)</p>
        </div>
        <div className="rounded-2xl border border-[#EBDDA8] bg-[#FDF8E7]/60 p-3.5 shadow-sm">
          <p className="font-bold text-[#7A5F0A]">Somali</p>
          <p className="mt-1 font-serif text-xl font-bold text-[#7A5F0A] tabular-nums">
            {trackSummary.somali}
          </p>
          <p className="text-[11px] text-[#55536B]">Somali Language (Somali QUASO)</p>
        </div>
        <div className="rounded-2xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 shadow-sm">
          <p className="font-bold text-[#55536B]">Untagged</p>
          <p className="mt-1 font-serif text-xl font-bold text-[#18153A] tabular-nums">
            {trackSummary.unassigned}
          </p>
          <p className="text-[11px] text-[#55536B]">No past observations yet — choose track</p>
        </div>
      </div>

      {/* Review cadence status card */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
          reviewStatus.due
            ? "border-[#EBDDA8] bg-[#FDF8E7]"
            : "border-[#CFE5AE] bg-[#EEF6E2]/70"
        }`}
      >
        <div className="flex items-start gap-3">
          <CalendarClock
            className={`h-5 w-5 shrink-0 mt-0.5 ${reviewStatus.due ? "text-[#7A5F0A]" : "text-[#24400A]"}`}
            strokeWidth={1.75}
          />
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-[#1B1361] text-sm">
              {reviewStatus.neverReviewed
                ? "Initial teacher list confirmation pending"
                : reviewStatus.due
                  ? "5-week scheduled teacher review is due"
                  : "Campus teacher roster is confirmed"}
            </p>
            <p className="text-[#55536B]">
              {reviewStatus.lastReviewedAt
                ? `Last confirmed on ${formatDateDMY(reviewStatus.lastReviewedAt.slice(0, 10))}${data.lastReviewedBy ? ` by ${data.lastReviewedBy}` : ""}. Next 5-week reminder: ${reviewStatus.nextDueDateIso ? formatDateDMY(reviewStatus.nextDueDateIso) : "in 35 days"}.`
                : "Teachers have been pre-arranged using past observations. Correct any mistakes, add newly hired teachers, mark leavers as Left, then click Confirm roster is up to date."}
            </p>
          </div>
        </div>
        <StatusBadge
          label={reviewStatus.due ? "Confirmation due" : `Next check in ${reviewStatus.daysUntilNextReview}d`}
          tone={reviewStatus.due ? "amber" : "green"}
        />
      </div>

      {readOnlyPreview ? (
        <div className="rounded-2xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-3 text-xs font-medium text-[#1B1361]">
          Read-Only Preview mode: you are viewing what the school head (Headteacher / Principal) sees. Edits and confirmations are locked in preview.
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? <UxErrorBanner title="Could not update teacher roster." reason={errorMsg} /> : null}

      {/* Add new teacher (scoped strictly to campus) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAction(
            {
              action: "add",
              name: newName,
              campus: newCampus,
              section: newSection,
              track: newTrack,
            },
            () => {
              setNewName("");
              setAddedThisSession((n) => n + 1);
            }
          );
        }}
        className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-sm font-bold text-[#1B1361] flex items-center gap-1.5">
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Add newly employed teacher
          </h2>
          <span className="text-[11px] text-[#55536B]">
            Enter full two-part name (e.g. Amina Hassan) and pick English Medium, Arabic, or Somali.
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-5 text-xs">
          <input
            type="text"
            required
            disabled={!canReviewMutate || busy}
            placeholder="Teacher full name (First Second) *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] px-3 py-2 sm:col-span-2 disabled:bg-[#F5F5F9]"
          />
          <select
            required
            disabled={!canReviewMutate || busy || data.allowedCampuses.length <= 1}
            value={newCampus}
            onChange={(e) => setNewCampus(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2 disabled:bg-[#F5F5F9]"
          >
            {data.allowedCampuses.length === 0 ? (
              <option value="">No campus assigned</option>
            ) : (
              data.allowedCampuses.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))
            )}
          </select>
          <select
            required
            disabled={!canReviewMutate || busy}
            value={newSection}
            onChange={(e) => setNewSection(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2 disabled:bg-[#F5F5F9]"
          >
            <option value="">Section *</option>
            {availableSections.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            required
            disabled={!canReviewMutate || busy}
            aria-label="Teaching track"
            value={newTrack}
            onChange={(e) => setNewTrack(e.target.value as TeachingTrack)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2 disabled:bg-[#F5F5F9]"
          >
            <option value="English">English Medium</option>
            <option value="Arabic">Arabic (Arabic/Tafsir/Quran)</option>
            <option value="Somali">Somali (Somali Language)</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={busy || !canReviewMutate}
          className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
        >
          Add teacher to campus
        </button>
      </form>

      {/* Inline rename helper for two-name cleanup */}
      {renamingRow ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction(
              {
                action: "rename",
                id: renamingRow.id,
                oldName: renamingRow.name,
                campus: renamingRow.campus,
                section: renamingRow.section,
                newName: renameDraft,
              },
              () => setRenamingRow(null)
            );
          }}
          className="rounded-2xl border-2 border-[#1B1361] bg-white p-4 shadow-sm space-y-2.5 text-xs"
        >
          <p className="font-serif text-sm font-bold text-[#1B1361]">
            Update &ldquo;{renamingRow.name}&rdquo; to full two-part name
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              placeholder="First and second name (e.g. Maria Hassan)"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="flex-1 min-w-[240px] rounded-xl border border-[#D4D6E4] px-3 py-2"
            />
            <button
              type="submit"
              disabled={busy || !canReviewMutate}
              className="rounded-xl bg-[#1B1361] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              Save full name
            </button>
            <button
              type="button"
              onClick={() => setRenamingRow(null)}
              className="rounded-xl border border-[#D4D6E4] px-3 py-2 text-[#55536B]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {/* Filters */}
      <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#55536B]" strokeWidth={1.75} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search teacher, section, or subject..."
            className="w-full rounded-xl border border-[#D4D6E4] pl-8 pr-3 py-2"
          />
        </div>
        <select
          aria-label="Filter by section"
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2"
        >
          <option value="">All sections</option>
          {distinctSections.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by track"
          value={trackFilter}
          onChange={(e) => setTrackFilter(e.target.value as "" | TeachingTrack | "unassigned")}
          className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2"
        >
          <option value="">All tracks</option>
          <option value="English">English Medium</option>
          <option value="Arabic">Arabic</option>
          <option value="Somali">Somali</option>
          <option value="unassigned">Untagged only</option>
        </select>
        <div className="inline-flex flex-wrap rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-1 font-semibold">
          {(
            [
              { key: "Active", label: `Active (${counts.active})` },
              ...(counts.needsTrack > 0
                ? [{ key: "NeedsTrack", label: `Needs track (${counts.needsTrack})` }]
                : []),
              { key: "Left", label: `Left (${counts.left})` },
              ...(counts.cleanup > 0
                ? [{ key: "Cleanup", label: `Name cleanup (${counts.cleanup})` }]
                : []),
            ] as Array<{ key: "Active" | "NeedsTrack" | "Left" | "Cleanup"; label: string }>
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTabFilter(t.key)}
              className={`rounded-lg px-3 py-1 transition-colors ${
                tabFilter === t.key ? "bg-[#1B1361] text-white" : "text-[#55536B]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Campus roster list */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No teachers match the selected filter"
          description="Use Add newly employed teacher above if a teacher is missing from your campus roster."
        />
      ) : (
        <div className="rounded-2xl border border-[#E4E6F0] bg-white shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E4E6F0] bg-[#FAFBFD] text-[11px] font-bold uppercase text-[#55536B]">
              <tr>
                <th className="py-3 px-4">Teacher</th>
                <th className="py-3 px-3">Section</th>
                <th className="py-3 px-3">Department / Track</th>
                <th className="py-3 px-3">Observations</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F1F7]">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-[#FAFBFD]">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#18153A] flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#55536B]" strokeWidth={1.75} />
                      {row.name}
                    </p>
                    <p className="text-[11px] text-[#55536B]">{row.campus}</p>
                    {row.needsTwoNameCleanup && row.status === "Active" ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A6700]">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Needs full two-part name
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 px-3 text-[#55536B]">{row.section}</td>
                  <td className="py-3 px-3">
                    <div className="space-y-1">
                      <select
                        aria-label={`Track for ${row.name}`}
                        disabled={busy || !canReviewMutate || row.status !== "Active"}
                        value={row.track || ""}
                        onChange={(e) => {
                          const val = e.target.value as TeachingTrack | "";
                          if (!val) return;
                          void runAction({
                            action: "set_track",
                            id: row.id,
                            name: row.name,
                            campus: row.campus,
                            section: row.section,
                            track: val,
                          });
                        }}
                        className={`rounded-lg border px-2 py-1 text-xs font-semibold bg-white disabled:bg-[#F5F5F9] ${
                          row.track
                            ? "border-[#CFCDE0] text-[#1B1361]"
                            : "border-[#EBDDA8] bg-[#FDF8E7] text-[#7A5F0A]"
                        }`}
                      >
                        {!row.track ? <option value="">Select track...</option> : null}
                        {(Object.keys(TRACK_LABELS) as TeachingTrack[]).map((trk) => (
                          <option key={trk} value={trk}>
                            {TRACK_LABELS[trk]}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#55536B] flex items-center gap-1">
                        {row.trackSource === "Auto" ? (
                          <>
                            <Sparkles className="h-2.5 w-2.5 text-[#C9A227]" />
                            Auto from obs
                            {row.observedSubjectsSummary ? ` (${row.observedSubjectsSummary})` : ""}
                          </>
                        ) : row.trackSource === "Manual" ? (
                          <span>Saved placement</span>
                        ) : (
                          <span>Awaiting placement</span>
                        )}
                      </p>
                    </div>
                  </td>
                  <td className="py-3 px-3 tabular-nums text-[#55536B]">
                    {row.observationsCount > 0
                      ? `${row.observationsCount} (${row.latestDate ? formatDateDMY(row.latestDate) : ""})`
                      : "0"}
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={
                        row.status === "Left"
                          ? `Left${row.dateLeft ? ` (${formatDateDMY(row.dateLeft)})` : ""}`
                          : "Active"
                      }
                      tone={row.status === "Left" ? "neutral" : "green"}
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-2">
                      {row.status === "Active" && row.needsTwoNameCleanup && canReviewMutate ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRenamingRow(row);
                            setRenameDraft("");
                          }}
                          className="rounded-lg border border-[#EBDDA8] bg-[#FDF8E7] px-2.5 py-1 font-semibold text-[#7A5F0A] hover:bg-[#F9EEC8]"
                        >
                          Fix name
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#55536B]">
                          {row.status === "Left" ? "Left" : "In roster"}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Manage teachers modal (safe two-step Mark Left / Restore Active) */}
      {manageOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage campus teacher status"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#D4D6E4] bg-white p-5 shadow-xl space-y-4 text-xs max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Manage campus teachers (Mark Left / Restore)
                </h2>
                <p className="text-[#55536B]">
                  Moving a teacher to Left removes them from active rosters while keeping all historical observation scores intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManageOpen(false);
                  setManageConfirmRow(null);
                }}
                className="rounded-lg p-1 text-[#55536B] hover:bg-[#EEEDF7]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {manageConfirmRow ? (
              <div className="rounded-xl border-2 border-[#F1B7B1] bg-[#FDECEA] p-4 space-y-3">
                <p className="font-serif text-sm font-bold text-[#B42318]">
                  {manageConfirmRow.status === "Active"
                    ? `Confirm marking "${manageConfirmRow.name}" as Left?`
                    : `Restore "${manageConfirmRow.name}" to Active?`}
                </p>
                <p className="text-[#55536B]">
                  {manageConfirmRow.campus} · {manageConfirmRow.section} ·{" "}
                  {manageConfirmRow.observationsCount} past observation(s) will remain preserved.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const target = manageConfirmRow;
                      if (target.status === "Active") {
                        void runAction(
                          {
                            action: "mark_left",
                            id: target.id,
                            name: target.name,
                            campus: target.campus,
                            section: target.section,
                          },
                          () => {
                            setLeftThisSession((n) => n + 1);
                            setManageConfirmRow(null);
                          }
                        );
                      } else {
                        void runAction(
                          {
                            action: "restore_active",
                            id: target.id,
                          },
                          () => setManageConfirmRow(null)
                        );
                      }
                    }}
                    className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
                      manageConfirmRow.status === "Active" ? "bg-[#B42318]" : "bg-[#24400A]"
                    }`}
                  >
                    {manageConfirmRow.status === "Active" ? "Confirm Mark Left" : "Confirm Restore Active"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setManageConfirmRow(null)}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-semibold text-[#18153A]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#55536B]" strokeWidth={1.75} />
              <input
                type="search"
                value={manageQuery}
                onChange={(e) => setManageQuery(e.target.value)}
                placeholder="Search teacher by name or section..."
                className="w-full rounded-xl border border-[#D4D6E4] pl-8 pr-3 py-2"
              />
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-[#F0F1F7] rounded-xl border border-[#E4E6F0]">
              {data.teachers
                .filter((r) => {
                  const mq = manageQuery.trim().toLowerCase();
                  if (!mq) return true;
                  return (
                    r.name.toLowerCase().includes(mq) ||
                    r.section.toLowerCase().includes(mq)
                  );
                })
                .map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18153A] truncate">{row.name}</p>
                      <p className="text-[11px] text-[#55536B]">
                        {row.section} · {row.status}
                        {row.observationsCount > 0 ? ` · ${row.observationsCount} obs` : ""}
                      </p>
                    </div>
                    {row.status === "Active" ? (
                      <button
                        type="button"
                        disabled={busy || !canReviewMutate}
                        onClick={() => setManageConfirmRow(row)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F1B7B1] bg-[#FDECEA] px-2.5 py-1 font-semibold text-[#B42318] hover:bg-[#FAD6D2] disabled:opacity-50"
                      >
                        <UserMinus className="h-3 w-3" strokeWidth={1.75} />
                        Mark Left
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !canReviewMutate}
                        onClick={() => setManageConfirmRow(row)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CFE5AE] bg-[#EEF6E2] px-2.5 py-1 font-semibold text-[#24400A] hover:bg-[#E1F0CC] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        Restore Active
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
