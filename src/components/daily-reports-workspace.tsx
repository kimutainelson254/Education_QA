"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
} from "lucide-react";
import { EmptyState, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface CampusOption {
  name: string;
  sections: string[];
}

interface PulledObs {
  id: string;
  teacherName: string | null;
  subject: string | null;
  className: string | null;
  percentage: number | null;
  remarks: string | null;
  rubricPdfUrl: string | null;
}

interface DailyReportRow {
  id: string;
  visitDate: string | null;
  campus: string | null;
  sectionVisited: string | null;
  officerName: string | null;
  lessonsObserved: number | null;
  cleanliness: string | null;
  generalNotes: string | null;
  redFlags: string | null;
  greenFlags: string | null;
  pdfUrl: string | null;
  isNonObservation: boolean | null;
}

const DRAFT_KEY = "quaso_daily_draft_v1";

export function DailyReportsWorkspace() {
  const sp = useSearchParams();
  const [mode, setMode] = useState<"observation" | "non_observation">(
    sp.get("mode") === "nonobs" ? "non_observation" : "observation"
  );

  const [campuses, setCampuses] = useState<CampusOption[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [dailyTarget, setDailyTarget] = useState(3);
  const [reports, setReports] = useState<DailyReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [visitDate, setVisitDate] = useState("");
  const [campus, setCampus] = useState("");
  const [sectionVisited, setSectionVisited] = useState("");
  const [reportingTime, setReportingTime] = useState("07:00");
  const [lateBusesRaw, setLateBusesRaw] = useState("");
  const [arrivalComments, setArrivalComments] = useState("");
  const [routineType, setRoutineType] = useState("Assembly");
  const [routineStart, setRoutineStart] = useState("07:15");
  const [routineEnd, setRoutineEnd] = useState("07:40");
  const [lessonsBegan, setLessonsBegan] = useState("07:45");
  const [routineComments, setRoutineComments] = useState("");
  const [cleanliness, setCleanliness] = useState<"Good" | "Fair" | "Poor">("Good");
  const [envComments, setEnvComments] = useState("");
  const [snackBreak, setSnackBreak] = useState<"Yes" | "No" | "N/A">("Yes");
  const [lunchBreak, setLunchBreak] = useState<"Yes" | "No" | "N/A">("Yes");
  const [homeTime, setHomeTime] = useState<"Yes" | "No" | "N/A">("Yes");
  const [breaksComments, setBreaksComments] = useState("");
  const [schoolActivity, setSchoolActivity] = useState("None");
  const [activityDetails, setActivityDetails] = useState("");
  const [lessonReason, setLessonReason] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [bookRating, setBookRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [bookNote, setBookNote] = useState("");
  const [plansRating, setPlansRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [plansNote, setPlansNote] = useState("");
  const [syllabusRating, setSyllabusRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [syllabusNote, setSyllabusNote] = useState("");
  const [followRating, setFollowRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [followNote, setFollowNote] = useState("");
  const [teachersAbsent, setTeachersAbsent] = useState("");
  const [redFlags, setRedFlags] = useState("");
  const [greenFlags, setGreenFlags] = useState("");

  // Non-observation mode fields
  const [nonObsCampuses, setNonObsCampuses] = useState<string[]>([]);
  const [nonObsNotes, setNonObsNotes] = useState("");

  const [pulledObs, setPulledObs] = useState<PulledObs[]>([]);
  const [pulling, setPulling] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [draftSavedAt, setDraftSavedAt] = useState("");

  useEffect(() => {
    setMode(sp.get("mode") === "nonobs" ? "non_observation" : "observation");
  }, [sp]);

  // Restore local offline draft if present
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, string>;
        if (d.campus) setCampus(d.campus);
        if (d.sectionVisited) setSectionVisited(d.sectionVisited);
        if (d.generalNotes) setGeneralNotes(d.generalNotes);
        if (d.redFlags) setRedFlags(d.redFlags);
        if (d.greenFlags) setGreenFlags(d.greenFlags);
        if (d.nonObsNotes) setNonObsNotes(d.nonObsNotes);
      }
    } catch {
      // ignore invalid localStorage
    }
  }, []);

  // Auto-save draft on change
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ campus, sectionVisited, generalNotes, redFlags, greenFlags, nonObsNotes })
      );
      setDraftSavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
    } catch {
      // ignore storage quota errors
    }
  }, [campus, sectionVisited, generalNotes, redFlags, greenFlags, nonObsNotes]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/daily");
      const json = (await res.json()) as {
        today?: string;
        dailyTarget?: number;
        campuses?: CampusOption[];
        sections?: string[];
        reports?: DailyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load daily reports.");
      if (json.today && !visitDate) setVisitDate(json.today);
      if (json.dailyTarget) setDailyTarget(json.dailyTarget);
      if (json.campuses) setCampuses(json.campuses);
      if (json.sections) setSections(json.sections);
      setReports(json.reports || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load daily reports.");
    } finally {
      setLoading(false);
    }
  }, [visitDate]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const pullObservations = useCallback(async (targetDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return;
    setPulling(true);
    try {
      const res = await fetch(`/api/reports/daily?pullDate=${encodeURIComponent(targetDate)}`);
      if (res.ok) {
        const json = (await res.json()) as { observations?: PulledObs[] };
        setPulledObs(json.observations || []);
      }
    } finally {
      setPulling(false);
    }
  }, []);

  useEffect(() => {
    if (visitDate && mode === "observation") {
      void pullObservations(visitDate);
    }
  }, [visitDate, mode, pullObservations]);

  function parseLateBuses(): Array<{ bus: string; time: string }> {
    if (!lateBusesRaw.trim()) return [];
    return lateBusesRaw
      .split(",")
      .map((part) => {
        const clean = part.trim();
        const m = clean.match(/^(.+?)\s+@?\s*(\d{1,2}:\d{2})$/);
        if (m) return { bus: m[1].trim(), time: m[2] };
        return { bus: clean, time: "07:30" };
      })
      .filter((b) => b.bus);
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice("");
    setErrorMsg("");

    try {
      const payload =
        mode === "non_observation"
          ? {
              mode: "non_observation",
              visitDate,
              reportingTime,
              campuses: nonObsCampuses,
              reportText: nonObsNotes,
            }
          : {
              mode: "observation",
              visitDate,
              campus,
              sectionVisited,
              reportingTime,
              lateBuses: parseLateBuses(),
              arrivalComments,
              routineType,
              routineStart,
              routineEnd,
              lessonsBegan,
              routineComments,
              cleanliness,
              envComments,
              snackBreak,
              lunchBreak,
              homeTime,
              breaksComments,
              schoolActivity,
              activityDetails,
              lessonReason,
              generalNotes,
              bookRating,
              bookNote,
              plansRating,
              plansNote,
              syllabusRating,
              syllabusNote,
              followRating,
              followNote,
              teachersAbsent,
              redFlags,
              greenFlags,
            };

      const res = await fetch("/api/reports/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not submit daily report.");
      setNotice(json.message || "Daily report saved.");
      localStorage.removeItem(DRAFT_KEY);
      await loadReports();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Your daily report could not be saved. Your draft stays saved on this device."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const campusObj = campuses.find((c) => c.name === campus);
  const availableSections = campusObj ? campusObj.sections : sections;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Daily reports</h1>
          <p className="text-sm text-[#55536B]">
            File observation-day or non-observation campus visit reports.{" "}
            {draftSavedAt ? `Draft backed up on this device (${draftSavedAt}).` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode("observation")}
              className={`rounded-xl px-3.5 py-1.5 transition-colors ${
                mode === "observation"
                  ? "bg-[#1B1361] text-white"
                  : "text-[#55536B] hover:bg-[#EEEDF7]"
              }`}
            >
              Observation visit
            </button>
            <button
              type="button"
              onClick={() => setMode("non_observation")}
              className={`rounded-xl px-3.5 py-1.5 transition-colors ${
                mode === "non_observation"
                  ? "bg-[#C9A227] text-[#1B1361]"
                  : "text-[#55536B] hover:bg-[#FDF8E7]"
              }`}
            >
              Non-observation visit
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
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
          title="Daily report needs attention before saving."
          reason={errorMsg}
          nextStep="Fix the field described above and press Submit again. Your typed notes remain saved locally."
        />
      ) : null}

      <form
        onSubmit={submitForm}
        className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-6"
      >
        {/* Print Letterhead Header (visible on print) */}
        <div className="hidden print-only border-b-2 border-[#1B1361] pb-3 mb-4">
          <p className="font-serif text-lg font-bold text-[#1B1361]">
            ELM INTERNATIONAL SCHOOLS — QUASO DAILY REPORT
          </p>
          <p className="text-xs text-[#55536B]">
            Date: {visitDate} · Mode: {mode === "non_observation" ? "Non-Observation Visit" : "Observation Visit"}
          </p>
        </div>

        {/* Mode: Non-Observation Visit */}
        {mode === "non_observation" ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] p-4 text-xs text-[#1B1361]">
              Use this mode for administrative visits, exams monitoring, meetings, or operational checks when no classroom rubrics were scored. Numeric observation scores stay null and are never counted as 0.
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">
                Visit date *
                <input
                  type="date"
                  required
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Reporting time *
                <input
                  type="time"
                  required
                  value={reportingTime}
                  onChange={(e) => setReportingTime(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold">Campuses visited *</p>
              <div className="flex flex-wrap gap-2">
                {campuses.map((c) => {
                  const checked = nonObsCampuses.includes(c.name);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() =>
                        setNonObsCampuses((prev) =>
                          checked ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                        )
                      }
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        checked
                          ? "border-[#1B1361] bg-[#1B1361] text-white"
                          : "border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              Campus visit notes &amp; key findings *
              <textarea
                rows={6}
                required
                value={nonObsNotes}
                onChange={(e) => setNonObsNotes(e.target.value)}
                placeholder="Describe campus routines, operational findings, actions taken, and follow-up points..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
          </div>
        ) : (
          /* Mode: Full Observation Visit Report */
          <div className="space-y-6">
            {/* Step 1: Campus & Timing */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs font-semibold">
                Visit date *
                <input
                  type="date"
                  required
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Campus visited *
                <select
                  required
                  value={campus}
                  onChange={(e) => {
                    setCampus(e.target.value);
                    setSectionVisited("");
                  }}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">Choose campus</option>
                  {campuses.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Section visited *
                <select
                  required
                  value={sectionVisited}
                  onChange={(e) => setSectionVisited(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">Choose section</option>
                  {availableSections.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Reporting time *
                <input
                  type="time"
                  required
                  value={reportingTime}
                  onChange={(e) => setReportingTime(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>

            {/* Pulled Observations Box */}
            <div className="rounded-2xl border border-[#E4E6F0] bg-[#F6F7FB] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                    Lessons observed on {visitDate || "selected date"} ({pulledObs.length} / target{" "}
                    {dailyTarget})
                  </h2>
                  <p className="text-xs text-[#55536B]">
                    Pulled automatically from Lesson Observations (App B) for your account.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pulling}
                  onClick={() => void pullObservations(visitDate)}
                  className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361]"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {pulling ? "Refreshing..." : "Pull observations"}
                </button>
              </div>

              {pulledObs.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {pulledObs.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-[#E4E6F0] bg-white px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#18153A] truncate">{o.teacherName}</p>
                        <p className="text-[11px] text-[#55536B] truncate">
                          {o.subject || o.className || "Observation"}
                        </p>
                      </div>
                      <StatusBadge
                        label={`${o.percentage ?? 0}%`}
                        tone={
                          (o.percentage ?? 0) >= 85
                            ? "green"
                            : (o.percentage ?? 0) < 50
                              ? "red"
                              : "amber"
                        }
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {pulledObs.length < dailyTarget ? (
                <label className="block space-y-1 text-xs font-semibold text-[#8A5300]">
                  Reason (&lt; {dailyTarget} lessons observed) *
                  <input
                    type="text"
                    required
                    value={lessonReason}
                    onChange={(e) => setLessonReason(e.target.value)}
                    placeholder="Required when fewer lessons than your daily target were observed"
                    className="w-full rounded-xl border border-[#F3D9A6] bg-white px-3 py-2 text-sm font-normal text-[#18153A]"
                  />
                </label>
              ) : null}
            </div>

            {/* Routines & Cleanliness & Supervision */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs font-semibold">
                Morning routine type
                <select
                  value={routineType}
                  onChange={(e) => setRoutineType(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="Assembly">Assembly</option>
                  <option value="Morning Line-up">Morning Line-up</option>
                  <option value="Morning Prep">Morning Prep</option>
                  <option value="Not Recorded">Not Recorded</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Routine start
                <input
                  type="time"
                  value={routineStart}
                  onChange={(e) => setRoutineStart(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Routine end
                <input
                  type="time"
                  value={routineEnd}
                  onChange={(e) => setRoutineEnd(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Lessons began
                <input
                  type="time"
                  value={lessonsBegan}
                  onChange={(e) => setLessonsBegan(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold">
                School cleanliness *
                <select
                  value={cleanliness}
                  onChange={(e) => setCleanliness(e.target.value as "Good" | "Fair" | "Poor")}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Poor">Poor</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Snack break supervised *
                <select
                  value={snackBreak}
                  onChange={(e) => setSnackBreak(e.target.value as "Yes" | "No" | "N/A")}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="N/A">N/A</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Lunch break supervised *
                <select
                  value={lunchBreak}
                  onChange={(e) => setLunchBreak(e.target.value as "Yes" | "No" | "N/A")}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="N/A">N/A</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Home time supervised *
                <select
                  value={homeTime}
                  onChange={(e) => setHomeTime(e.target.value as "Yes" | "No" | "N/A")}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="N/A">N/A</option>
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1 text-xs font-semibold">
                Late buses (e.g. &ldquo;Bus 4 07:35, Bus 9 07:45&rdquo;)
                <input
                  type="text"
                  value={lateBusesRaw}
                  onChange={(e) => setLateBusesRaw(e.target.value)}
                  placeholder="Optional comma-separated bus & time"
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold">
                School activity *
                <select
                  value={schoolActivity}
                  onChange={(e) => setSchoolActivity(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="None">None</option>
                  <option value="Assessment / Exams">Assessment / Exams</option>
                  <option value="Staff Briefing">Staff Briefing</option>
                  <option value="Co-curricular / Event">Co-curricular / Event</option>
                  <option value="Other">Other</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold">
                Teachers absent
                <input
                  type="text"
                  value={teachersAbsent}
                  onChange={(e) => setTeachersAbsent(e.target.value)}
                  placeholder="Name (reason); optional"
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>

            {/* Academic Checks */}
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { label: "Book scrutiny", rating: bookRating, setRating: setBookRating, note: bookNote, setNote: setBookNote },
                { label: "Lesson plans & schemes", rating: plansRating, setRating: setPlansRating, note: plansNote, setNote: setPlansNote },
                { label: "Syllabus coverage", rating: syllabusRating, setRating: setSyllabusRating, note: syllabusNote, setNote: setSyllabusNote },
                { label: "Follow-up on recommendations", rating: followRating, setRating: setFollowRating, note: followNote, setNote: setFollowNote },
              ].map((dom) => (
                <div key={dom.label} className="rounded-xl border border-[#E4E6F0] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1B1361]">{dom.label}</span>
                    <select
                      value={dom.rating}
                      onChange={(e) =>
                        dom.setRating(e.target.value as "Not Checked" | "Good" | "Fair" | "Poor")
                      }
                      className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      <option value="Not Checked">Not Checked</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Poor">Poor</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={dom.note}
                    onChange={(e) => dom.setNote(e.target.value)}
                    placeholder={`Notes for ${dom.label.toLowerCase()}...`}
                    className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Narratives & Flags */}
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-xs font-semibold">
                Arrival &amp; routine notes
                <textarea
                  rows={2}
                  value={arrivalComments || routineComments}
                  onChange={(e) => {
                    setArrivalComments(e.target.value);
                    setRoutineComments(e.target.value);
                  }}
                  className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-xs font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Environment &amp; breaks notes
                <textarea
                  rows={2}
                  value={envComments || breaksComments}
                  onChange={(e) => {
                    setEnvComments(e.target.value);
                    setBreaksComments(e.target.value);
                  }}
                  className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-xs font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Activity details
                <textarea
                  rows={2}
                  value={activityDetails}
                  onChange={(e) => setActivityDetails(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-xs font-normal"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-[#B42318]">
                Red flags
                <textarea
                  rows={2}
                  value={redFlags}
                  onChange={(e) => setRedFlags(e.target.value)}
                  placeholder="Urgent concerns requiring escalation or immediate follow-up"
                  className="w-full rounded-xl border border-[#F1B7B1] p-2.5 text-sm font-normal text-[#18153A]"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-[#24400A]">
                Green flags &amp; commendations
                <textarea
                  rows={2}
                  value={greenFlags}
                  onChange={(e) => setGreenFlags(e.target.value)}
                  placeholder="Notable strengths and exemplary teacher practices"
                  className="w-full rounded-xl border border-[#CFE5AE] p-2.5 text-sm font-normal text-[#18153A]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              General notes for the day
              <textarea
                rows={4}
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder="Overall operational summary, key takeaways, and tomorrow's follow-up priorities..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
          </div>
        )}

        <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E6F0]">
          <p className="text-xs text-[#55536B]">
            Submitting updates any existing entry you filed for the same date, campus, and section.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B1361] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />
            {submitting ? "Saving report..." : "Submit daily report"}
          </button>
        </div>
      </form>

      {/* Historical & Newly Filed Daily Reports */}
      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-serif text-base font-bold text-[#1B1361]">
          Submitted daily reports ({reports.length})
        </h2>
        {loading ? (
          <SkeletonCard rows={4} />
        ) : reports.length === 0 ? (
          <EmptyState
            title="No daily reports yet"
            description="Complete the form above to record your first campus visit."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#EEEDF7] text-[#1B1361]">
                <tr>
                  <th className="p-3 text-left">Visit date</th>
                  <th className="p-3 text-left">Officer</th>
                  <th className="p-3 text-left">Campus &amp; section</th>
                  <th className="p-3 text-center">Mode</th>
                  <th className="p-3 text-right">Lessons</th>
                  <th className="p-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E6F0]">
                {reports.slice(0, 30).map((r) => (
                  <tr key={r.id} className="hover:bg-[#F6F7FB]">
                    <td className="p-3 tabular-nums whitespace-nowrap text-[#55536B]">
                      {r.visitDate}
                    </td>
                    <td className="p-3 font-semibold text-[#18153A]">{r.officerName}</td>
                    <td className="p-3">
                      <p className="font-medium">{r.campus}</p>
                      <p className="text-[11px] text-[#55536B]">{r.sectionVisited || "—"}</p>
                    </td>
                    <td className="p-3 text-center">
                      <StatusBadge
                        label={r.isNonObservation ? "Non-obs visit" : "Observation"}
                        tone={r.isNonObservation ? "amber" : "navy"}
                      />
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {r.isNonObservation ? "—" : (r.lessonsObserved ?? 0)}
                    </td>
                    <td className="p-3 text-right">
                      {r.pdfUrl ? (
                        <a
                          href={r.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#EEEDF7] px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#DFDDF0]"
                        >
                          <FileText className="h-3 w-3" strokeWidth={1.75} />
                          PDF
                          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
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
