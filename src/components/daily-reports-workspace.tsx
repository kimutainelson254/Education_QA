"use client";

import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  enqueueOfflineReport,
  flushOfflineOutbox,
  listOfflineOutbox,
  onOutboxChange,
  removeOfflineOutboxItem,
  type OfflineOutboxItem,
} from "@/lib/offline/draft-queue";
import { formatDateDMY, formatDateTimeDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import {
  DailyPrintReport,
  isMainOfficeLocation,
  type DailyPrintData,
} from "./daily-print-report";
import {
  AiActionStatus,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  InfoTip,
  PdfLink,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";
import { SchoolClosedBanner } from "./ui/school-closed-banner";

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
  submittedAt?: string | null;
  visitDate: string | null;
  reportingTime?: string | null;
  campus: string | null;
  sectionVisited: string | null;
  officerName: string | null;
  lessonsObserved: number | null;
  lateBusesText?: string | null;
  arrivalComments?: string | null;
  routineType?: string | null;
  routineStart?: string | null;
  routineEnd?: string | null;
  lessonsBegan?: string | null;
  routineComments?: string | null;
  cleanliness: string | null;
  environmentComments?: string | null;
  snackSupervised?: string | null;
  lunchSupervised?: string | null;
  homeTimeSupervised?: string | null;
  breaksComments?: string | null;
  schoolActivity?: string | null;
  activityDetails?: string | null;
  fewerLessonsReason?: string | null;
  teachersObservedText?: string | null;
  bookScrutiny?: string | null;
  bookScrutinyNotes?: string | null;
  lessonPlansRating?: string | null;
  lessonPlansNotes?: string | null;
  schemesOfWorkRating?: string | null;
  schemesOfWorkNotes?: string | null;
  syllabusCoverage?: string | null;
  syllabusNotes?: string | null;
  followUpRating?: string | null;
  followUpNotes?: string | null;
  teachersAbsentText?: string | null;
  generalNotes: string | null;
  redFlags: string | null;
  greenFlags: string | null;
  pdfUrl: string | null;
  isNonObservation: boolean | null;
}

const DRAFT_KEY = "quaso_daily_draft_v1";
const ACTIVITY_OPTIONS = [
  "None",
  "Assembly",
  "Class Meetings",
  "Competition/Sports",
  "Exams",
  "Parents' Meeting",
  "Other",
] as const;

export function DailyReportsWorkspace() {
  const sp = useSearchParams();
  const [mode, setMode] = useState<"observation" | "non_observation">(
    sp.get("mode") === "nonobs" ? "non_observation" : "observation"
  );

  const [campuses, setCampuses] = useState<CampusOption[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [dailyTarget, setDailyTarget] = useState(3);
  const [currentUser, setCurrentUser] = useState<{ name: string; role: string } | null>(null);
  const [printingRow, setPrintingRow] = useState<DailyReportRow | null>(null);
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
  const [reports, setReports] = useState<DailyReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [visitDate, setVisitDate] = useState("");
  const [campus, setCampus] = useState("");
  const [sectionVisited, setSectionVisited] = useState("");
  const [reportingTime, setReportingTime] = useState("07:00");
  const [lateBusesRaw, setLateBusesRaw] = useState("");
  const [lateBusName, setLateBusName] = useState("");
  const [lateBusTime, setLateBusTime] = useState("07:35");
  const [arrivalComments, setArrivalComments] = useState("");
  const [routineType, setRoutineType] = useState<"Assembly" | "Morning Prep" | "Not Recorded">("Assembly");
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
  const [schoolActivity, setSchoolActivity] = useState<(typeof ACTIVITY_OPTIONS)[number]>("None");
  const [activityDetails, setActivityDetails] = useState("");
  const [lessonReason, setLessonReason] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");

  const [bookRating, setBookRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [bookNote, setBookNote] = useState("");
  const [plansRating, setPlansRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [plansNote, setPlansNote] = useState("");
  const [schemesRating, setSchemesRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [schemesNote, setSchemesNote] = useState("");
  const [syllabusRating, setSyllabusRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [syllabusNote, setSyllabusNote] = useState("");
  const [followRating, setFollowRating] = useState<"Not Checked" | "Good" | "Fair" | "Poor">("Not Checked");
  const [followNote, setFollowNote] = useState("");

  // Teachers absent interactive chips
  const [absentChips, setAbsentChips] = useState<string[]>([]);
  const [absentInput, setAbsentInput] = useState("");

  const [redFlags, setRedFlags] = useState("");
  const [greenFlags, setGreenFlags] = useState("");

  // Non-observation mode fields
  const [nonObsCampuses, setNonObsCampuses] = useState<string[]>([]);
  const [nonObsNotes, setNonObsNotes] = useState("");

  const [pulledObs, setPulledObs] = useState<PulledObs[]>([]);
  const [pulling, setPulling] = useState(false);
  const [outboxItems, setOutboxItems] = useState<OfflineOutboxItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [draftSavedAt, setDraftSavedAt] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [showAllSubmitted, setShowAllSubmitted] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);
  const [isSchoolDayToday, setIsSchoolDayToday] = useState(true);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [prevAiSnapshot, setPrevAiSnapshot] = useState<{
    generalNotes: string;
    redFlags: string;
    greenFlags: string;
    nonObsNotes: string;
  } | null>(null);

  useEffect(() => {
    setMode(sp.get("mode") === "nonobs" ? "non_observation" : "observation");
  }, [sp]);

  // Restore local draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, unknown>;
        if (typeof d.campus === "string") setCampus(d.campus);
        if (typeof d.sectionVisited === "string") setSectionVisited(d.sectionVisited);
        if (typeof d.generalNotes === "string") setGeneralNotes(d.generalNotes);
        if (typeof d.redFlags === "string") setRedFlags(d.redFlags);
        if (typeof d.greenFlags === "string") setGreenFlags(d.greenFlags);
        if (typeof d.nonObsNotes === "string") setNonObsNotes(d.nonObsNotes);
        if (Array.isArray(d.absentChips)) setAbsentChips(d.absentChips.map(String));
      }
    } catch {
      // ignore invalid storage
    }
  }, []);

  const persistDraftNow = useCallback((showBanner = false) => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          campus,
          sectionVisited,
          generalNotes,
          redFlags,
          greenFlags,
          nonObsNotes,
          absentChips,
        })
      );
      const t = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      setDraftSavedAt(t);
      if (showBanner) setNotice(`Draft saved on this device (${t}).`);
    } catch {
      // ignore quota errors
    }
  }, [campus, sectionVisited, generalNotes, redFlags, greenFlags, nonObsNotes, absentChips]);

  useEffect(() => {
    persistDraftNow(false);
  }, [persistDraftNow]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/daily");
      const json = (await res.json()) as {
        today?: string;
        closureStatus?: SchoolClosureStatus;
        isSchoolDayToday?: boolean;
        currentUser?: { name: string; role: string };
        dailyTarget?: number;
        campuses?: CampusOption[];
        sections?: string[];
        reports?: DailyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load daily reports.");
      if (json.today && !visitDate) setVisitDate(json.today);
      if (json.closureStatus) setClosureStatus(json.closureStatus);
      if (typeof json.isSchoolDayToday === "boolean") setIsSchoolDayToday(json.isSchoolDayToday);
      if (json.currentUser) setCurrentUser(json.currentUser);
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

  useEffect(() => {
    const syncList = () => {
      void listOfflineOutbox().then(setOutboxItems);
    };
    syncList();
    return onOutboxChange(syncList);
  }, []);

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

  function addAbsentChip() {
    const clean = absentInput.trim();
    if (!clean) return;
    if (!absentChips.includes(clean)) setAbsentChips((p) => [...p, clean]);
    setAbsentInput("");
  }

  function clearDraftConfirmed() {
    localStorage.removeItem(DRAFT_KEY);
    setCampus("");
    setSectionVisited("");
    setGeneralNotes("");
    setRedFlags("");
    setGreenFlags("");
    setNonObsNotes("");
    setNonObsCampuses([]);
    setAbsentChips([]);
    setConfirmClearOpen(false);
    setDraftSavedAt("");
    setNotice("Draft cleared from this device.");
  }

  async function polishDailyWithAi() {
    setPolishing(true);
    setAiStatus(null);
    const snapshot = { generalNotes, redFlags, greenFlags, nonObsNotes };
    const fields =
      mode === "non_observation"
        ? { nonObsNotes }
        : { generalNotes, redFlags, greenFlags };
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "polish",
          reportType: mode === "non_observation" ? "Daily Non-Observation" : "Daily Report",
          fields,
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields) {
        throw new Error(json.error || "Could not polish report notes.");
      }
      setPrevAiSnapshot(snapshot);
      if (mode === "non_observation" && json.fields.nonObsNotes) {
        setNonObsNotes(json.fields.nonObsNotes);
      } else {
        if (json.fields.generalNotes) setGeneralNotes(json.fields.generalNotes);
        if (json.fields.redFlags) setRedFlags(json.fields.redFlags);
        if (json.fields.greenFlags) setGreenFlags(json.fields.greenFlags);
      }
      setAiStatus({
        ok: true,
        text: `Polished with AI (${json.model || "Gemini"}). Review all edits before submitting.`,
      });
    } catch (err) {
      setAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Could not polish report notes.",
      });
    } finally {
      setPolishing(false);
    }
  }

  function undoAiPolish() {
    if (!prevAiSnapshot) return;
    setGeneralNotes(prevAiSnapshot.generalNotes);
    setRedFlags(prevAiSnapshot.redFlags);
    setGreenFlags(prevAiSnapshot.greenFlags);
    setNonObsNotes(prevAiSnapshot.nonObsNotes);
    setPrevAiSnapshot(null);
    setAiStatus({ ok: true, text: "Restored your text from before the last AI polish." });
  }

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
    setNotice("");
    setErrorMsg("");

    // Client-side validation with explicit messages (never blocked silently inside collapsed sections)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
      setErrorMsg("Choose a valid visit date before submitting.");
      return;
    }
    if (!reportingTime.trim()) {
      setErrorMsg("Enter your arrival / reporting time before submitting.");
      return;
    }
    if (mode === "non_observation") {
      if (nonObsCampuses.length === 0) {
        setErrorMsg("Select at least one campus or Main Office visited before submitting.");
        return;
      }
      if (nonObsNotes.trim().length < 10) {
        setErrorMsg("Enter at least 10 characters under Daily work / campus visit notes before submitting.");
        return;
      }
    } else {
      if (!campus.trim()) {
        setErrorMsg("Select the campus visited in Section 1 before submitting.");
        return;
      }
      if (!sectionVisited.trim()) {
        setErrorMsg("Select the section visited in Section 1 before submitting.");
        return;
      }
      if (pulledObs.length < dailyTarget && !lessonReason.trim()) {
        setErrorMsg(
          `Only ${pulledObs.length} of ${dailyTarget} target lessons were pulled for ${formatDateDMY(visitDate)}. Explain why in Section 5 before submitting.`
        );
        return;
      }
    }

    setSubmitting(true);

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
              schemesRating,
              schemesNote,
              syllabusRating,
              syllabusNote,
              followRating,
              followNote,
              teachersAbsent: absentChips.join("; "),
              redFlags,
              greenFlags,
            };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineReport({
          kind: mode === "non_observation" ? "daily_non_obs" : "daily_observation",
          title: `${formatDateDMY(visitDate)} · ${mode === "non_observation" ? nonObsCampuses.join(", ") || "Non-Observation" : campus || "Daily Visit"}`,
          payload,
        });
        setNotice(
          "You are offline. This report is queued safely in IndexedDB on this device and will send automatically when your connection returns."
        );
        localStorage.removeItem(DRAFT_KEY);
        return;
      }

      try {
        const res = await fetch("/api/reports/daily", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as { id?: string; message?: string; error?: string };
        if (!res.ok) throw new Error(json.error || "Could not submit daily report.");
        if (json.id) setLastSavedId(json.id);
        setNotice(
          `${json.message || "Daily report saved."} (${formatDateDMY(visitDate)})`
        );
        localStorage.removeItem(DRAFT_KEY);
        await loadReports();
      } catch (networkErr) {
        if (networkErr instanceof TypeError) {
          await enqueueOfflineReport({
            kind: mode === "non_observation" ? "daily_non_obs" : "daily_observation",
            title: `${formatDateDMY(visitDate)} · ${mode === "non_observation" ? nonObsCampuses.join(", ") || "Non-Observation" : campus || "Daily Visit"}`,
            payload,
          });
          setNotice(
            "Connection dropped while sending. Your report was saved in the device offline queue and will retry automatically."
          );
          return;
        }
        throw networkErr;
      }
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
  const ratedDomains = [
    bookRating,
    plansRating,
    schemesRating,
    syllabusRating,
    followRating,
  ].filter((r) => r !== "Not Checked").length;
  const latestReport =
    (lastSavedId ? reports.find((r) => r.id === lastSavedId) : null) || reports[0] || null;
  const nonObsChipChoices = ["Main Office", ...campuses.map((c) => c.name)];

  return (
    <div className="space-y-6 pb-8">
      <PrintOrientation orientation="portrait" />
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Daily reports</h1>
            <InfoTip text="Switch between Observation Visit (full 8-section form) and Non-Observation Visit (campus meetings, exams, or office checks)." />
          </div>
          <p className="text-sm text-[#55536B]">
            {draftSavedAt
              ? `Auto-saved locally on this device (${draftSavedAt}).`
              : "All entries save cleanly to D1 and print on A4 letterhead."}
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
            onClick={() => {
              flushSync(() => setPrintingRow(null));
              const activeCampuses =
                mode === "non_observation"
                  ? nonObsCampuses.join(", ") || "Main Office"
                  : campus || "Campus";
              const prefix = isMainOfficeLocation(activeCampuses)
                ? "Daily_Report"
                : "Daily_Campus_Report";
              printWithTitle(
                `ELM_QA_${prefix}_${(visitDate ? formatDateDMY(visitDate) : "Today").replace(/\//g, "-")}`,
                "portrait"
              );
            }}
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

      <SchoolClosedBanner
        status={closureStatus}
        context="daily"
        isHod={currentUser?.role === "HOD"}
      />

      {closureStatus?.isClosed || !isSchoolDayToday ? (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-[#CBD7EB] bg-[#F2F6FC] px-4 py-2 text-xs font-semibold text-[#1B1361]">
          <span>
            {closureStatus?.isClosed
              ? `Daily reporting paused (${closureStatus.label || "Schools closed"})`
              : "Non-school day (weekend / holiday) — no daily report due today"}
          </span>
          <span className="text-[11px] text-[#55536B]">Deadline reminders paused</span>
        </div>
      ) : (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-[#E9D796] bg-[#FDF8E8] px-4 py-2 text-xs font-semibold text-[#7A5D0B]">
          <span>Daily submission deadline: 8:30 PM EAT (school days, Sat–Wed)</span>
          <span className="text-[11px]">Reminder sent 30 min prior (8:00 PM EAT) via Bell &amp; Email</span>
        </div>
      )}

      {errorMsg ? (
        <UxErrorBanner
          title="Daily report needs attention before saving."
          reason={errorMsg}
          nextStep="Review the highlighted section below and press Submit again. Your typed notes stay saved locally."
        />
      ) : null}

      {outboxItems.length > 0 ? (
        <div className="no-print rounded-2xl border border-[#F3D9A6] bg-[#FDF9EE] p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#8A5300] flex items-center gap-1.5">
              <UploadCloud className="h-4 w-4" strokeWidth={1.75} />
              Waiting to be sent from this device ({outboxItems.length})
            </span>
            <button
              type="button"
              onClick={async () => {
                const res = await flushOfflineOutbox();
                if (res.sent > 0) {
                  setNotice(`Sent ${res.sent} queued offline report(s).`);
                  await loadReports();
                } else {
                  setErrorMsg("Still unable to reach the server. Your reports remain safely queued.");
                }
              }}
              className="rounded-xl bg-[#1B1361] px-3 py-1 font-semibold text-white"
            >
              Send now
            </button>
          </div>
          <div className="space-y-1">
            {outboxItems.map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#EBDDA8] px-3 py-1.5"
              >
                <span className="font-medium text-[#18153A] truncate">
                  {it.title} ({formatDateTimeDMY(it.queuedAt)})
                </span>
                <button
                  type="button"
                  onClick={() => void removeOfflineOutboxItem(it.id)}
                  className="text-[#B42318] hover:underline shrink-0 inline-flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                  Discard
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Formatted A4 Print-Only Sheet (either selected submitted row or current form) */}
      <DailyPrintReport
        data={(() => {
          if (printingRow) {
            const rowObs = (printingRow.teachersObservedText || "")
              .split(";")
              .map((s) => s.trim())
              .filter(Boolean)
              .map((entry) => {
                const m = entry.match(/^(.+?)\s*\((\d+(?:\.\d+)?)%\)$/);
                return m
                  ? { teacherName: m[1].trim(), percentage: Number(m[2]) }
                  : { teacherName: entry };
              });
            const rowPrint: DailyPrintData = {
              isNonObservation: Boolean(printingRow.isNonObservation),
              officerName: printingRow.officerName || "QUASO Officer",
              campusLabel: printingRow.campus || "Not specified",
              sectionVisited: printingRow.sectionVisited || "",
              visitDate: printingRow.visitDate || "",
              reportingTime: printingRow.reportingTime || "—",
              notesText: printingRow.generalNotes || "",
              lateBusesText: printingRow.lateBusesText || "",
              arrivalComments: printingRow.arrivalComments || "",
              routineType: printingRow.routineType || "",
              routineStart: printingRow.routineStart || "",
              routineEnd: printingRow.routineEnd || "",
              lessonsBegan: printingRow.lessonsBegan || "",
              routineComments: printingRow.routineComments || "",
              cleanliness: printingRow.cleanliness || "",
              envComments: printingRow.environmentComments || "",
              snackBreak: printingRow.snackSupervised || "",
              lunchBreak: printingRow.lunchSupervised || "",
              homeTime: printingRow.homeTimeSupervised || "",
              breaksComments: printingRow.breaksComments || "",
              schoolActivity: printingRow.schoolActivity || "",
              activityDetails: printingRow.activityDetails || "",
              lessonsObservedCount: printingRow.lessonsObserved ?? rowObs.length,
              lessonReason: printingRow.fewerLessonsReason || "",
              observedTeachers: rowObs,
              teachersAbsent: printingRow.teachersAbsentText || "",
              domains: [
                {
                  label: "Book scrutiny",
                  rating: printingRow.bookScrutiny || "Not Checked",
                  note: printingRow.bookScrutinyNotes || "",
                },
                {
                  label: "Lesson plans",
                  rating: printingRow.lessonPlansRating || "Not Checked",
                  note: printingRow.lessonPlansNotes || "",
                },
                {
                  label: "Schemes of work",
                  rating: printingRow.schemesOfWorkRating || "Not Checked",
                  note: printingRow.schemesOfWorkNotes || "",
                },
                {
                  label: "Syllabus coverage",
                  rating: printingRow.syllabusCoverage || "Not Checked",
                  note: printingRow.syllabusNotes || "",
                },
                {
                  label: "Follow-up on previous recommendations",
                  rating: printingRow.followUpRating || "Not Checked",
                  note: printingRow.followUpNotes || "",
                },
              ],
              redFlags: printingRow.redFlags || "",
              greenFlags: printingRow.greenFlags || "",
              submittedAtLabel: printingRow.submittedAt
                ? `Filed ${formatDateTimeDMY(printingRow.submittedAt)}`
                : undefined,
            };
            return rowPrint;
          }

          const draftCampuses =
            mode === "non_observation"
              ? nonObsCampuses.join(", ") || "Main Office"
              : campus || "Not selected";
          const draftPrint: DailyPrintData = {
            isNonObservation: mode === "non_observation",
            officerName: currentUser?.name || "QUASO Officer",
            officerRole: currentUser?.role || undefined,
            campusLabel: draftCampuses,
            sectionVisited: mode === "observation" ? sectionVisited : "",
            visitDate,
            reportingTime,
            notesText: mode === "non_observation" ? nonObsNotes : generalNotes,
            lateBusesText: lateBusesRaw,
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
            lessonsObservedCount: pulledObs.length,
            dailyTarget,
            lessonReason,
            observedTeachers: pulledObs.map((o) => ({
              teacherName: o.teacherName || "Teacher",
              detail: o.subject || o.className || "",
              percentage: o.percentage,
            })),
            teachersAbsent: absentChips.join(", "),
            domains: [
              { label: "Book scrutiny", rating: bookRating, note: bookNote },
              { label: "Lesson plans", rating: plansRating, note: plansNote },
              { label: "Schemes of work", rating: schemesRating, note: schemesNote },
              { label: "Syllabus coverage", rating: syllabusRating, note: syllabusNote },
              {
                label: "Follow-up on previous recommendations",
                rating: followRating,
                note: followNote,
              },
            ],
            redFlags,
            greenFlags,
          };
          return draftPrint;
        })()}
      />

      <form noValidate onSubmit={submitForm} className="no-print space-y-4">
        {mode === "non_observation" ? (
          <div className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-5">
            <div className="flex items-center">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Non-Observation Visit
              </h2>
              <InfoTip text="Select one or more campuses or Main Office. Weekly compilation turns non-observation days into an executive summary without recording 0% observation scores." />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">
                1. Visit date *
                <input
                  type="date"
                  required
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Arrival / reporting time *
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
              <p className="text-xs font-semibold">Campus(es) or Main Office visited *</p>
              <div className="flex flex-wrap gap-1.5">
                {nonObsChipChoices.map((c) => {
                  const checked = nonObsCampuses.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setNonObsCampuses((prev) =>
                          checked ? prev.filter((x) => x !== c) : [...prev, c]
                        )
                      }
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        checked
                          ? "border-[#1B1361] bg-[#1B1361] text-white"
                          : "border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              2. Daily work / campus visit notes *
              <textarea
                rows={6}
                required
                value={nonObsNotes}
                onChange={(e) => setNonObsNotes(e.target.value)}
                placeholder="Describe campus routines, exam invigilation, meetings, operational findings, and next steps..."
                className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
              />
            </label>
            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={polishing}
                onClick={() => void polishDailyWithAi()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {polishing ? "Polishing..." : "Polish Full Report with AI"}
              </button>
              {prevAiSnapshot ? (
                <button
                  type="button"
                  onClick={undoAiPolish}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Undo AI change
                </button>
              ) : null}
              <AiActionStatus status={aiStatus} />
            </div>
          </div>
        ) : (
          /* Collapsible Numbered Sections 1..8 matching elm_revamp_preview.html */
          <div className="space-y-3.5">
            {/* 1. Campus, Section & Arrival */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>1. Campus, Section &amp; Arrival</span>
                <StatusBadge
                  label={campus && sectionVisited ? "Complete" : "Needs campus"}
                  tone={campus && sectionVisited ? "green" : "amber"}
                />
              </summary>
              <div className="mt-4 space-y-4">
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

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 text-xs font-semibold">
                    <label className="block space-y-1">
                      <span>Late buses (e.g. &ldquo;Bus 4 07:35, Bus 9 07:45&rdquo;)</span>
                      <input
                        type="text"
                        value={lateBusesRaw}
                        onChange={(e) => setLateBusesRaw(e.target.value)}
                        placeholder="Optional comma-separated bus & time"
                        className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-xs font-normal"
                      />
                    </label>
                    <div className="no-print flex flex-wrap items-center gap-1.5 font-normal">
                      <input
                        type="text"
                        aria-label="Late bus number or route"
                        placeholder="Bus #"
                        value={lateBusName}
                        onChange={(e) => setLateBusName(e.target.value)}
                        className="w-24 rounded-lg border border-[#D4D6E4] px-2.5 py-1 text-xs"
                      />
                      <input
                        type="time"
                        aria-label="Late bus arrival time"
                        value={lateBusTime}
                        onChange={(e) => setLateBusTime(e.target.value)}
                        className="rounded-lg border border-[#D4D6E4] px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const label = lateBusName.trim() || "Bus";
                          const entry = `${label} ${lateBusTime || "07:35"}`;
                          setLateBusesRaw((prev) => (prev.trim() ? `${prev.trim()}, ${entry}` : entry));
                          setLateBusName("");
                        }}
                        className="rounded-lg border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] hover:bg-[#E2E0F2]"
                      >
                        + Add time
                      </button>
                    </div>
                  </div>
                  <label className="space-y-1 text-xs font-semibold">
                    Arrival &amp; gate notes (optional)
                    <input
                      type="text"
                      value={arrivalComments}
                      onChange={(e) => setArrivalComments(e.target.value)}
                      className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-xs font-normal"
                    />
                  </label>
                </div>
              </div>
            </details>

            {/* 2. Morning Routine */}
            <details className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>2. Morning Routine</span>
                <StatusBadge label={routineType} tone="navy" />
              </summary>
              <div className="mt-4 space-y-4">
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center font-semibold text-[#55536B]">
                    <span>Routine type</span>
                    <InfoTip text="Record assembly or morning prep times and the exact time active lessons started." />
                  </div>
                  <ChipGroup
                    options={["Assembly", "Morning Prep", "Not Recorded"] as const}
                    value={routineType}
                    onChange={setRoutineType}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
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
                    First lesson began at
                    <input
                      type="time"
                      value={lessonsBegan}
                      onChange={(e) => setLessonsBegan(e.target.value)}
                      className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={routineComments}
                  onChange={(e) => setRoutineComments(e.target.value)}
                  placeholder="Routine notes (optional)"
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-xs"
                />
              </div>
            </details>

            {/* 3. Environment & Breaks */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>3. Environment &amp; Breaks</span>
                <StatusBadge
                  label={`Cleanliness: ${cleanliness}`}
                  tone={cleanliness === "Poor" ? "red" : cleanliness === "Fair" ? "amber" : "green"}
                />
              </summary>
              <div className="mt-4 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <span className="font-semibold text-[#55536B]">School cleanliness *</span>
                  <ChipGroup
                    options={["Good", "Fair", "Poor"] as const}
                    value={cleanliness}
                    onChange={setCleanliness}
                  />
                </div>
                <input
                  type="text"
                  value={envComments}
                  onChange={(e) => setEnvComments(e.target.value)}
                  placeholder="Environment notes (optional)"
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-xs"
                />
                <div className="grid gap-4 sm:grid-cols-3 pt-1">
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#55536B]">Snack break supervised?</span>
                    <ChipGroup
                      size="sm"
                      options={["Yes", "No", "N/A"] as const}
                      value={snackBreak}
                      onChange={setSnackBreak}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#55536B]">Lunch break supervised?</span>
                    <ChipGroup
                      size="sm"
                      options={["Yes", "No", "N/A"] as const}
                      value={lunchBreak}
                      onChange={setLunchBreak}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#55536B]">Home time supervised?</span>
                    <ChipGroup
                      size="sm"
                      options={["Yes", "No", "N/A"] as const}
                      value={homeTime}
                      onChange={setHomeTime}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={breaksComments}
                  onChange={(e) => setBreaksComments(e.target.value)}
                  placeholder="Break supervision notes (optional)"
                  className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 text-xs"
                />
              </div>
            </details>

            {/* 4. School Activities Today */}
            <details className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>4. School Activities Today</span>
                <StatusBadge
                  label={schoolActivity}
                  tone={schoolActivity === "None" ? "green" : "navy"}
                />
              </summary>
              <div className="mt-4 space-y-3 text-xs">
                <ChipGroup
                  options={ACTIVITY_OPTIONS}
                  value={schoolActivity}
                  onChange={setSchoolActivity}
                />
                {schoolActivity !== "None" ? (
                  <textarea
                    rows={2}
                    value={activityDetails}
                    onChange={(e) => setActivityDetails(e.target.value)}
                    placeholder="Short description of the activity..."
                    className="w-full rounded-xl border border-[#D4D6E4] p-2.5 text-xs"
                  />
                ) : null}
              </div>
            </details>

            {/* 5. Lessons Observed Today (Auto-Pulled) */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>5. Lessons You Observed Today (Auto-Pulled)</span>
                <StatusBadge
                  label={`${pulledObs.length} / ${dailyTarget} ${
                    pulledObs.length >= dailyTarget ? "Target met" : "Below target"
                  }`}
                  tone={pulledObs.length >= dailyTarget ? "green" : "amber"}
                />
              </summary>
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#55536B]">
                    Pulled automatically from Lesson Observations (App B) for {visitDate ? formatDateDMY(visitDate) : "today"}.
                  </p>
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
                        className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2 text-xs flex items-center justify-between gap-2"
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
                    Why fewer lessons than your daily target ({dailyTarget})? *
                    <input
                      type="text"
                      required
                      value={lessonReason}
                      onChange={(e) => setLessonReason(e.target.value)}
                      placeholder="e.g. Exams on the timetable, staff meeting, or travel"
                      className="w-full rounded-xl border border-[#F3D9A6] bg-white px-3 py-2 text-xs font-normal text-[#18153A]"
                    />
                  </label>
                ) : null}
              </div>
            </details>

            {/* 6. Quality Checks (All 5 Domains + Teachers Absent) */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>6. Quality Checks (All 5 Domains &amp; Attendance)</span>
                <StatusBadge
                  label={`${ratedDomains} / 5 rated`}
                  tone={ratedDomains > 0 ? "green" : "amber"}
                />
              </summary>
              <div className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    {
                      label: "Book scrutiny",
                      rating: bookRating,
                      setRating: setBookRating,
                      note: bookNote,
                      setNote: setBookNote,
                    },
                    {
                      label: "Lesson plans",
                      rating: plansRating,
                      setRating: setPlansRating,
                      note: plansNote,
                      setNote: setPlansNote,
                    },
                    {
                      label: "Schemes of work",
                      rating: schemesRating,
                      setRating: setSchemesRating,
                      note: schemesNote,
                      setNote: setSchemesNote,
                    },
                    {
                      label: "Syllabus coverage",
                      rating: syllabusRating,
                      setRating: setSyllabusRating,
                      note: syllabusNote,
                      setNote: setSyllabusNote,
                    },
                    {
                      label: "Follow-up on previous recommendations",
                      rating: followRating,
                      setRating: setFollowRating,
                      note: followNote,
                      setNote: setFollowNote,
                    },
                  ].map((dom) => (
                    <div
                      key={dom.label}
                      className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 space-y-2.5 text-xs"
                    >
                      <p className="font-bold text-[#1B1361]">{dom.label}</p>
                      <ChipGroup
                        size="sm"
                        options={["Good", "Fair", "Poor", "Not Checked"] as const}
                        value={dom.rating}
                        onChange={dom.setRating}
                      />
                      <input
                        type="text"
                        value={dom.note}
                        onChange={(e) => dom.setNote(e.target.value)}
                        placeholder={`Notes on ${dom.label.toLowerCase()}...`}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>

                {/* Teachers Absent interactive tag chips */}
                <div className="border-t border-[#E4E6F0] pt-3 space-y-2 text-xs">
                  <div className="flex items-center font-bold text-[#1B1361]">
                    <span>Teachers absent</span>
                    <InfoTip text="Type a teacher name (and optional reason in brackets) and press Enter to add a chip. Leave empty if full attendance." />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {absentChips.length === 0 ? (
                      <span className="rounded-full bg-[#EEEDF7] px-2.5 py-1 font-semibold text-[#1B1361]">
                        None logged
                      </span>
                    ) : (
                      absentChips.map((chip) => (
                        <span
                          key={chip}
                          className="inline-flex items-center gap-1 rounded-full border border-[#F3D9A6] bg-[#FDF3E1] px-2.5 py-1 font-semibold text-[#8A5300]"
                        >
                          {chip}
                          <button
                            type="button"
                            aria-label={`Remove ${chip}`}
                            onClick={() => setAbsentChips((p) => p.filter((x) => x !== chip))}
                          >
                            <X className="h-3 w-3" strokeWidth={2} />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={absentInput}
                      onChange={(e) => setAbsentInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addAbsentChip();
                        }
                      }}
                      placeholder="Type teacher name + optional reason, then press Enter..."
                      className="flex-1 rounded-xl border border-[#D4D6E4] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={addAbsentChip}
                      className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </details>

            {/* 7. Red Flags & Green Flags */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>7. Red Flags &amp; Green Flags</span>
                <StatusBadge
                  label={redFlags || greenFlags ? "Entered" : "Optional"}
                  tone={redFlags || greenFlags ? "green" : "neutral"}
                />
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-semibold text-[#B42318]">
                  Red flags: urgent concerns
                  <textarea
                    rows={3}
                    value={redFlags}
                    onChange={(e) => setRedFlags(e.target.value)}
                    placeholder="Urgent concerns requiring escalation or immediate follow-up"
                    className="w-full rounded-xl border border-[#F1B7B1] p-2.5 text-sm font-normal text-[#18153A]"
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold text-[#24400A]">
                  Green flags: strengths &amp; commendations
                  <textarea
                    rows={3}
                    value={greenFlags}
                    onChange={(e) => setGreenFlags(e.target.value)}
                    placeholder="Notable strengths and exemplary practices"
                    className="w-full rounded-xl border border-[#CFE5AE] p-2.5 text-sm font-normal text-[#18153A]"
                  />
                </label>
              </div>
            </details>

            {/* 8. Notes for the Day */}
            <details open className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-serif text-sm font-bold text-[#1B1361] flex items-center justify-between gap-2">
                <span>8. Notes for the Day &amp; AI Polish</span>
                <StatusBadge
                  label={generalNotes.trim() ? "Drafted" : "Pending"}
                  tone={generalNotes.trim() ? "green" : "neutral"}
                />
              </summary>
              <div className="mt-4 space-y-3">
                <div className="flex items-center text-xs text-[#55536B]">
                  <span>Summary, operational takeaways, and tomorrow&apos;s priorities</span>
                  <InfoTip text="Strict Fact-Lock Polish fixes grammar and clarity while keeping teacher names, dates, counts, scores, and rating labels unchanged." />
                </div>
                <textarea
                  rows={4}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder="Overall operational summary, key takeaways, and tomorrow's follow-up priorities..."
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={polishing}
                    onClick={() => void polishDailyWithAi()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {polishing ? "Polishing..." : "Polish Full Report with AI"}
                  </button>
                  {prevAiSnapshot ? (
                    <button
                      type="button"
                      onClick={undoAiPolish}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Undo last AI change
                    </button>
                  ) : null}
                  <AiActionStatus status={aiStatus} />
                </div>
              </div>
            </details>
          </div>
        )}

        {/* Latest Daily PDF Banner (above sticky footer matching preview) */}
        {latestReport ? (
          <div className="no-print rounded-2xl border border-[#E4E6F0] border-l-4 border-l-[#8BBD42] bg-white p-4 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
            <div>
              <strong className="text-[#1B1361]">
                {lastSavedId && latestReport.id === lastSavedId
                  ? "Just Saved Daily Report:"
                  : "Latest Daily Report:"}
              </strong>{" "}
              <span className="text-[#55536B]">
                {latestReport.campus} · {formatDateDMY(latestReport.visitDate)} · {latestReport.officerName}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {latestReport.pdfUrl ? (
                <PdfLink href={latestReport.pdfUrl} label="Drive PDF" />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  flushSync(() => setPrintingRow(latestReport));
                  const prefix = isMainOfficeLocation(latestReport.campus)
                    ? "Daily_Report"
                    : "Daily_Campus_Report";
                  const reset = () => setPrintingRow(null);
                  window.addEventListener("afterprint", reset, { once: true });
                  printWithTitle(
                    `ELM_QA_${prefix}_${(formatDateDMY(latestReport.visitDate) || "Report").replace(/\//g, "-")}`,
                    "portrait"
                  );
                  window.setTimeout(reset, 4500);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Printer className="h-3 w-3" strokeWidth={1.75} />
                Open / Print PDF
              </button>
            </div>
          </div>
        ) : null}

        {/* Sticky Bottom Action Footer with inline save/error feedback */}
        <div className="no-print sticky bottom-3 z-20 rounded-2xl border border-[#E4E6F0] bg-white/95 backdrop-blur p-3.5 shadow-lg space-y-2.5">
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-4 py-2 text-xs font-bold text-[#B42318] hover:bg-[#FADBD8]"
            >
              Clear draft
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => persistDraftNow(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-4 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                Save draft now
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50"
              >
                <ClipboardCheck className="h-4 w-4" strokeWidth={2} />
                {submitting ? "Saving report..." : "Submit daily report"}
              </button>
            </div>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear Daily Report Draft?"
        description="Unsaved text in this form draft on your device will be cleared. Previously submitted reports in D1 and Google Sheets are never affected."
        confirmLabel="Clear draft"
        tone="danger"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={clearDraftConfirmed}
      />

      {/* Historical & Newly Filed Daily Reports (3 visible by default, collapsible) */}
      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Submitted daily reports ({reports.length})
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
        {loading ? (
          <SkeletonCard rows={3} />
        ) : reports.length === 0 ? (
          <EmptyState
            title="No daily reports yet"
            description="Complete the sections above to record your first campus visit."
          />
        ) : (
          <div className="space-y-3">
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
                  {(showAllSubmitted ? reports.slice(0, 30) : reports.slice(0, 3)).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F6F7FB]">
                      <td className="p-3 tabular-nums whitespace-nowrap text-[#55536B]">
                        {formatDateDMY(r.visitDate)}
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
                      <td className="p-3 text-right whitespace-nowrap space-x-2">
                        {r.pdfUrl ? <PdfLink href={r.pdfUrl} label="Drive PDF" /> : null}
                        <button
                          type="button"
                          onClick={() => {
                            flushSync(() => setPrintingRow(r));
                            const prefix = isMainOfficeLocation(r.campus)
                              ? "Daily_Report"
                              : "Daily_Campus_Report";
                            const reset = () => setPrintingRow(null);
                            window.addEventListener("afterprint", reset, { once: true });
                            printWithTitle(
                              `ELM_QA_${prefix}_${(formatDateDMY(r.visitDate) || "Report").replace(/\//g, "-")}`,
                              "portrait"
                            );
                            window.setTimeout(reset, 4500);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          <Printer className="h-3 w-3" strokeWidth={1.75} />
                          PDF
                        </button>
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
