"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import {
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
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

const WEEKLY_DRAFT_KEY = "quaso_weekly_draft_v2";
const DEFAULT_CATEGORIES = [
  "Safety & Facilities",
  "Academic Standards",
  "Curriculum Integrity",
  "Staffing & Logistics",
];

interface NewActionDraft {
  uid: string;
  category: string;
  campus: string;
  issueTitle: string;
  actionTitle: string;
  issue: string;
  actionPlan: string;
  ownerName: string;
  dueDate: string;
  priority: "Low" | "Medium" | "High";
  safeguarding: boolean;
  aiSuggested: boolean;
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

interface CampusSummaryRow {
  campus: string;
  visits: number;
  lateBuses: number;
  lessons: number;
  avgScorePct: number | null;
}

interface OpenActionSummary {
  id: string;
  weekEnd: string;
  issueTitle: string;
  issue: string;
  actionPlan: string;
  ownerName: string;
  dueDate: string;
  campus: string;
  category: string;
  priority: string;
  ageDays: number;
  overdue: boolean;
}

interface SuggestedActionIn {
  category: string;
  campus: string;
  issueTitle: string;
  actionTitle: string;
  issue: string;
  actionPlan: string;
  ownerName: string;
  dueDate: string;
  priority: "Low" | "Medium" | "High";
  safeguarding: boolean;
  aiSuggested: boolean;
}

interface WeeklyComputed {
  lessonsObserved: number;
  lessonsTarget?: number;
  avgScorePct: number | null;
  lateBuses: number;
  daysReported: number;
  schoolDays?: number;
  missingDays?: string[];
  actionsClosed: number;
  autoNonObsOnly: boolean;
  campusRows?: CampusSummaryRow[];
  openItems?: OpenActionSummary[];
  suggestedActions?: SuggestedActionIn[];
  redFlagCount?: number;
  greenFlagCount?: number;
  autoRed?: string;
  autoGreen?: string;
  autoOverview?: string;
  autoWeaknesses?: string;
  autoRecommendations?: string;
  autoPacing?: string;
  autoTraining?: string;
  autoCommendations?: string;
  dailyNotes: DailyNoteItem[];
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

function formatDeadlineBanner(deadlineIso: string): { text: string; overdue: boolean } | null {
  if (!deadlineIso) return null;
  const target = new Date(deadlineIso).getTime();
  if (!Number.isFinite(target)) return null;
  const diffMs = target - Date.now();
  const absMins = Math.round(Math.abs(diffMs) / 60_000);
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;
  const parts = [
    days > 0 ? `${days}d` : "",
    hours > 0 ? `${hours}h` : "",
    days === 0 ? `${mins}m` : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (diffMs >= 0) {
    return {
      text: `Weekly report due in ${parts || "less than a minute"} (Deadline: Thursday 1:30 PM EAT)`,
      overdue: false,
    };
  }
  return {
    text: `Weekly report overdue by ${parts || "1m"} (Deadline: Thursday 1:30 PM EAT)`,
    overdue: true,
  };
}

export function WeeklyReportsWorkspace() {
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [deadlineIso, setDeadlineIso] = useState("");
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);
  const [weekSchoolDays, setWeekSchoolDays] = useState<number>(5);
  const [actionOverdueDays, setActionOverdueDays] = useState(14);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [campuses, setCampuses] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [reportMode, setReportMode] = useState<"standard" | "non_obs">("standard");
  const [computed, setComputed] = useState<WeeklyComputed | null>(null);
  const [hasPulled, setHasPulled] = useState(false);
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

  const [openEarlier, setOpenEarlier] = useState<OpenActionSummary[]>([]);
  const [closingTarget, setClosingTarget] = useState<{ mode: "single" | "all"; id?: string } | null>(
    null
  );
  const [closureNote, setClosureNote] = useState("");
  const [closingBusy, setClosingBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [pulling, setPulling] = useState(false);
  const [aiBusyField, setAiBusyField] = useState<string | null>(null);
  const [draftingFull, setDraftingFull] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string; target?: string } | null>(null);
  const [showAllSubmitted, setShowAllSubmitted] = useState(false);
  const [prevSnapshot, setPrevSnapshot] = useState<Record<string, string> | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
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
        deadlineIso?: string;
        closureStatus?: SchoolClosureStatus;
        weekSchoolDays?: number;
        actionOverdueDays?: number;
        categories?: string[];
        campuses?: string[];
        owners?: string[];
        computed?: WeeklyComputed;
        reports?: WeeklyReportRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load weekly data.");
      if (json.weekStart) setWeekStart(json.weekStart);
      if (json.weekEnd) setWeekEnd(json.weekEnd);
      setDeadlineIso(json.deadlineIso || "");
      if (json.closureStatus) setClosureStatus(json.closureStatus);
      if (typeof json.weekSchoolDays === "number") setWeekSchoolDays(json.weekSchoolDays);
      if (typeof json.actionOverdueDays === "number") setActionOverdueDays(json.actionOverdueDays);
      if (json.categories && json.categories.length > 0) setCategories(json.categories);
      if (json.campuses) setCampuses(json.campuses);
      if (json.owners) setOwners(json.owners);
      if (json.computed) {
        setComputed(json.computed);
        setOpenEarlier(json.computed.openItems || []);
        setReportMode(json.computed.autoNonObsOnly ? "non_obs" : "standard");
        if (json.computed.autoRed && !redFlags.trim()) setRedFlags(json.computed.autoRed);
        if (json.computed.autoGreen && !greenFlags.trim()) setGreenFlags(json.computed.autoGreen);
      }
      setReports(json.reports || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load weekly data.");
    } finally {
      setLoading(false);
    }
  }, [greenFlags, redFlags]);

  useEffect(() => {
    void loadWeek();
    // Load initial week once cleanly; subsequent loads trigger via weekStart picker or Pull button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore local draft on initial mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(WEEKLY_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (typeof d.operationalOverview === "string" && d.operationalOverview)
        setOperationalOverview(d.operationalOverview);
      if (typeof d.systemicWeaknesses === "string" && d.systemicWeaknesses)
        setSystemicWeaknesses(d.systemicWeaknesses);
      if (typeof d.trainingConducted === "string" && d.trainingConducted)
        setTrainingConducted(d.trainingConducted);
      if (typeof d.pacingCurriculum === "string" && d.pacingCurriculum)
        setPacingCurriculum(d.pacingCurriculum);
      if (typeof d.recommendations === "string" && d.recommendations)
        setRecommendations(d.recommendations);
      if (typeof d.commendations === "string" && d.commendations)
        setCommendations(d.commendations);
      if (typeof d.redFlags === "string" && d.redFlags) setRedFlags(d.redFlags);
      if (typeof d.greenFlags === "string" && d.greenFlags) setGreenFlags(d.greenFlags);
      if (Array.isArray(d.newActions) && d.newActions.length > 0) {
        setNewActions(d.newActions as NewActionDraft[]);
      }
    } catch {
      // ignore invalid stored draft
    }
  }, []);

  function saveDraftToLocal(explicit = false) {
    try {
      localStorage.setItem(
        WEEKLY_DRAFT_KEY,
        JSON.stringify({
          operationalOverview,
          systemicWeaknesses,
          trainingConducted,
          pacingCurriculum,
          recommendations,
          commendations,
          redFlags,
          greenFlags,
          newActions,
        })
      );
      if (explicit) setNotice("Weekly draft saved on this device.");
    } catch {
      if (explicit) setErrorMsg("Could not save draft locally in browser storage.");
    }
  }

  useEffect(() => {
    const anyText = [
      operationalOverview,
      systemicWeaknesses,
      trainingConducted,
      pacingCurriculum,
      recommendations,
      commendations,
      redFlags,
      greenFlags,
    ].some((v) => v.trim().length > 0);
    if (anyText || newActions.length > 0) {
      saveDraftToLocal(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    operationalOverview,
    systemicWeaknesses,
    trainingConducted,
    pacingCurriculum,
    recommendations,
    commendations,
    redFlags,
    greenFlags,
    newActions,
  ]);

  async function pullWeeklyNumbersAndNotes() {
    setPulling(true);
    setErrorMsg("");
    setNotice("");
    try {
      const qs = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : "";
      const res = await fetch(`/api/reports/weekly${qs}`);
      const json = (await res.json()) as {
        weekStart?: string;
        weekEnd?: string;
        deadlineIso?: string;
        closureStatus?: SchoolClosureStatus;
        weekSchoolDays?: number;
        actionOverdueDays?: number;
        categories?: string[];
        campuses?: string[];
        owners?: string[];
        computed?: WeeklyComputed;
        reports?: WeeklyReportRow[];
        error?: string;
      };
      if (!res.ok || !json.computed) throw new Error(json.error || "Could not pull weekly data.");
      const c = json.computed;
      if (json.weekStart) setWeekStart(json.weekStart);
      if (json.weekEnd) setWeekEnd(json.weekEnd);
      setDeadlineIso(json.deadlineIso || "");
      if (json.closureStatus) setClosureStatus(json.closureStatus);
      if (typeof json.weekSchoolDays === "number") setWeekSchoolDays(json.weekSchoolDays);
      if (typeof json.actionOverdueDays === "number") setActionOverdueDays(json.actionOverdueDays);
      if (json.categories && json.categories.length > 0) setCategories(json.categories);
      if (json.campuses) setCampuses(json.campuses);
      if (json.owners) setOwners(json.owners);
      setComputed(c);
      setOpenEarlier(c.openItems || []);
      setReportMode(c.autoNonObsOnly ? "non_obs" : "standard");
      if (json.reports) setReports(json.reports);

      // Fill empty boxes or fresh flags
      if (c.autoRed) setRedFlags((prev) => (prev.trim() ? prev : c.autoRed!));
      if (c.autoGreen) setGreenFlags((prev) => (prev.trim() ? prev : c.autoGreen!));
      if (c.autoOverview) setOperationalOverview((prev) => (prev.trim() ? prev : c.autoOverview!));
      if (c.autoWeaknesses) setSystemicWeaknesses((prev) => (prev.trim() ? prev : c.autoWeaknesses!));
      if (c.autoRecommendations)
        setRecommendations((prev) => (prev.trim() ? prev : c.autoRecommendations!));
      if (c.autoPacing) setPacingCurriculum((prev) => (prev.trim() ? prev : c.autoPacing!));
      if (c.autoTraining) setTrainingConducted((prev) => (prev.trim() ? prev : c.autoTraining!));
      if (c.autoCommendations) setCommendations((prev) => (prev.trim() ? prev : c.autoCommendations!));

      // Replace untouched AI-suggested drafts with fresh suggestions while keeping officer-edited rows
      if (Array.isArray(c.suggestedActions)) {
        setNewActions((prev) => {
          const edited = prev.filter((row) => !row.aiSuggested);
          const fresh = c.suggestedActions!
            .filter(
              (sug) =>
                !edited.some(
                  (e) =>
                    e.category === sug.category &&
                    e.campus === sug.campus &&
                    e.issueTitle.toLowerCase() === sug.issueTitle.toLowerCase()
                )
            )
            .map((sug) => ({
              uid: crypto.randomUUID(),
              category: sug.category,
              campus: sug.campus,
              issueTitle: sug.issueTitle,
              actionTitle: sug.actionTitle,
              issue: sug.issue,
              actionPlan: sug.actionPlan,
              ownerName: sug.ownerName,
              dueDate: sug.dueDate,
              priority: sug.priority,
              safeguarding: sug.safeguarding,
              aiSuggested: true,
            }));
          return [...edited, ...fresh];
        });
      }

      setHasPulled(true);
      setNotice(
        `Pulled ${c.dailyNotes.length} daily report(s), ${c.lessonsObserved} lesson observation(s), and ${(c.suggestedActions || []).length} suggested action item(s) for ${formatDateDMY(json.weekStart || weekStart)} to ${formatDateDMY(json.weekEnd || weekEnd)}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not pull weekly data.");
    } finally {
      setPulling(false);
    }
  }

  function addActionInCategory(category: string) {
    const defaultDue = weekEnd
      ? new Date(new Date(`${weekEnd}T00:00:00Z`).getTime() + 14 * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : "";
    setNewActions((prev) => [
      ...prev,
      {
        uid: crypto.randomUUID(),
        category,
        campus: campuses[0] || "",
        issueTitle: "",
        actionTitle: "",
        issue: "",
        actionPlan: "",
        ownerName: owners[0] || "",
        dueDate: defaultDue,
        priority: "Medium",
        safeguarding: false,
        aiSuggested: false,
      },
    ]);
  }

  function updateAction(uid: string, patch: Partial<NewActionDraft>) {
    setNewActions((prev) =>
      prev.map((row) =>
        row.uid === uid ? { ...row, ...patch, aiSuggested: false } : row
      )
    );
  }

  async function confirmCloseEarlier() {
    if (!closingTarget) return;
    setClosingBusy(true);
    setErrorMsg("");
    try {
      if (closingTarget.mode === "single" && closingTarget.id) {
        const res = await fetch("/api/actions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "close",
            id: closingTarget.id,
            closureNote: closureNote.trim() || "Closed during weekly report review.",
          }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(json.error || "Could not close action item.");
        setOpenEarlier((prev) => prev.filter((item) => item.id !== closingTarget.id));
        setNotice("Action item closed and updated in the tracker.");
      } else if (closingTarget.mode === "all") {
        const ids = openEarlier.map((i) => i.id);
        const res = await fetch("/api/actions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "close_selected",
            ids,
            closureNote: closureNote.trim() || "Bulk closed during weekly report review.",
          }),
        });
        const json = (await res.json()) as { error?: string; message?: string };
        if (!res.ok) throw new Error(json.error || "Could not close open items.");
        setOpenEarlier([]);
        setNotice(json.message || `Closed ${ids.length} open action item(s).`);
      }
      setClosingTarget(null);
      setClosureNote("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not close action item.");
    } finally {
      setClosingBusy(false);
    }
  }

  function snapshotNarratives() {
    return {
      operationalOverview,
      systemicWeaknesses,
      trainingConducted,
      pacingCurriculum,
      recommendations,
      commendations,
    };
  }

  function restoreSnapshot(snap: Record<string, string>) {
    setOperationalOverview(snap.operationalOverview || "");
    setSystemicWeaknesses(snap.systemicWeaknesses || "");
    setTrainingConducted(snap.trainingConducted || "");
    setPacingCurriculum(snap.pacingCurriculum || "");
    setRecommendations(snap.recommendations || "");
    setCommendations(snap.commendations || "");
  }

  function buildWeeklyAiContext(): string {
    if (!computed) return `Week ${weekStart} to ${weekEnd}.`;
    const campusSummary = (computed.campusRows || [])
      .map(
        (r) =>
          `${r.campus}: ${r.visits} visits, ${r.lessons} lessons, avg ${r.avgScorePct ?? "N/A"}%, ${r.lateBuses} late buses`
      )
      .join("; ");
    const notes = computed.dailyNotes
      .map((d) => `${d.date} (${d.campus}): ${d.notes || "No general notes"}`)
      .join("\n");
    const actionsList = newActions
      .map((a) => `[${a.category}] ${a.campus}: ${a.issueTitle || a.issue} -> ${a.actionPlan}`)
      .join("\n");
    const openList = openEarlier
      .slice(0, 8)
      .map(
        (a) =>
          `${a.campus || "General"} [${a.priority}]: ${a.issueTitle}${a.overdue ? " (Overdue)" : ""}`
      )
      .join("; ");
    return [
      `Week: ${weekStart} to ${weekEnd} (${reportMode === "non_obs" ? "Non-Observation Executive Summary" : "Standard Observation Week"})`,
      `Days reported: ${computed.daysReported}${computed.schoolDays ? ` / ${computed.schoolDays}` : ""}, Lessons observed: ${computed.lessonsObserved} / ${computed.lessonsTarget ?? 15}, Average score: ${computed.avgScorePct ?? "N/A"}%, Late buses: ${computed.lateBuses}, Actions closed: ${computed.actionsClosed}`,
      campusSummary ? `Campus breakdown: ${campusSummary}` : "",
      redFlags ? `Red flags:\n${redFlags}` : "",
      greenFlags ? `Green flags:\n${greenFlags}` : "",
      actionsList ? `Planned action items:\n${actionsList}` : "",
      openList ? `Earlier open actions: ${openList}` : "",
      notes ? `Daily visit notes:\n${notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  async function draftWeeklyField(
    field: "operationalOverview" | "systemicWeaknesses" | "recommendations" | "commendations",
    instruction: string
  ) {
    setAiBusyField(field);
    setAiStatus(null);
    const current = snapshotNarratives();
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "Weekly Report",
          fieldName: field,
          scrubRoster: field !== "commendations",
          promptContext: `${instruction}\n\nExisting draft text (improve/complete if helpful):\n${current[field] || "None"}\n\n${buildWeeklyAiContext()}`,
        }),
      });
      const json = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "Could not draft section with AI.");
      setPrevSnapshot(current);
      if (field === "operationalOverview") setOperationalOverview(json.text);
      if (field === "systemicWeaknesses") setSystemicWeaknesses(json.text);
      if (field === "recommendations") setRecommendations(json.text);
      if (field === "commendations") setCommendations(json.text);
      setAiStatus({
        ok: true,
        text: `Drafted section with AI (${json.model || "Gemini"}).`,
        target: field,
      });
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

  async function draftFullWeeklyWithAi() {
    setDraftingFull(true);
    setAiStatus(null);
    const current = snapshotNarratives();
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_full",
          reportType: "Weekly Report",
          fieldName: "weeklyFullDraft",
          fields: current,
          promptContext: buildWeeklyAiContext(),
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields)
        throw new Error(json.error || "Could not draft full weekly report with AI.");
      setPrevSnapshot(current);
      if (json.fields.operationalOverview) setOperationalOverview(json.fields.operationalOverview);
      if (json.fields.systemicWeaknesses) setSystemicWeaknesses(json.fields.systemicWeaknesses);
      if (json.fields.trainingConducted) setTrainingConducted(json.fields.trainingConducted);
      if (json.fields.pacingCurriculum) setPacingCurriculum(json.fields.pacingCurriculum);
      if (json.fields.recommendations) setRecommendations(json.fields.recommendations);
      if (json.fields.commendations) setCommendations(json.fields.commendations);
      setAiStatus({
        ok: true,
        text: `Drafted full Weekly Report with AI (${json.model || "Gemini"}). Review all sections before submitting.`,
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

  async function polishFullWeeklyWithAi() {
    setPolishing(true);
    setAiStatus(null);
    const current = snapshotNarratives();
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "polish",
          reportType: "Weekly Report",
          fields: current,
        }),
      });
      const json = (await res.json()) as {
        fields?: Record<string, string>;
        model?: string;
        error?: string;
      };
      if (!res.ok || !json.fields)
        throw new Error(json.error || "Could not polish weekly report with AI.");
      setPrevSnapshot(current);
      if (json.fields.operationalOverview) setOperationalOverview(json.fields.operationalOverview);
      if (json.fields.systemicWeaknesses) setSystemicWeaknesses(json.fields.systemicWeaknesses);
      if (json.fields.trainingConducted) setTrainingConducted(json.fields.trainingConducted);
      if (json.fields.pacingCurriculum) setPacingCurriculum(json.fields.pacingCurriculum);
      if (json.fields.recommendations) setRecommendations(json.fields.recommendations);
      if (json.fields.commendations) setCommendations(json.fields.commendations);
      setAiStatus({
        ok: true,
        text: `Polished Weekly Report with AI (${json.model || "Gemini"}).`,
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

  function clearFormFields() {
    setOperationalOverview("");
    setSystemicWeaknesses("");
    setTrainingConducted("");
    setPacingCurriculum("");
    setRecommendations("");
    setCommendations("");
    setRedFlags("");
    setGreenFlags("");
    setNewActions([]);
    setPrevSnapshot(null);
    setConfirmClear(false);
    try {
      localStorage.removeItem(WEEKLY_DRAFT_KEY);
    } catch {
      // ignore
    }
    setNotice("Weekly form cleared.");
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
          newActions: newActions.map((a) => ({
            category: a.category,
            campus: a.campus,
            issueTitle: a.issueTitle,
            actionTitle: a.actionTitle,
            issue: a.issue,
            actionPlan: a.actionPlan,
            ownerName: a.ownerName,
            dueDate: a.dueDate,
            priority: a.priority,
            safeguarding: a.safeguarding,
            aiSuggested: a.aiSuggested,
          })),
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

  const deadlineInfo = formatDeadlineBanner(deadlineIso);

  return (
    <div className="space-y-5">
      <PrintOrientation orientation="portrait" />

      {/* Top Page Title & Action Strip */}
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Weekly report</h1>
            <InfoTip text="Auto-switches to Non-Observation Executive Summary when a week only has non-observation visits, keeping 0% observation figures out of the summary." />
          </div>
          <p className="text-sm text-[#55536B]">
            Your executive report for the Education Manager. Pull the week&apos;s numbers first:
            they fill the overview, flags and suggested action plans from your daily reports.
          </p>
        </div>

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

      {/* School closure notice or Deadline Countdown Strip */}
      {closureStatus?.isClosed || weekSchoolDays === 0 ? (
        <SchoolClosedBanner
          status={
            closureStatus?.isClosed
              ? closureStatus
              : {
                  isClosed: true,
                  kind: "holiday",
                  label: "Closed school week",
                  title: "Schools closed during this week",
                  detail:
                    "No weekly report is due for a closed school week — deadlines and reminders are paused.",
                  reopensOn: null,
                }
          }
          context="weekly"
        />
      ) : deadlineInfo ? (
        <div
          className={`no-print flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            deadlineInfo.overdue
              ? "border-[#F1B7B1] bg-[#FEF3F2] text-[#B42318]"
              : "border-[#E9D796] bg-[#FDF8E8] text-[#7A5D0B]"
          }`}
        >
          <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{deadlineInfo.text}</span>
        </div>
      ) : null}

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
          nextStep="Review the required sections below and try again."
        />
      ) : null}

      <PrintLetterhead
        title="QUASO Weekly Quality Assurance Report"
        subtitle={
          reportMode === "non_obs"
            ? "Non-Observation Executive Summary"
            : "Weekly Observations & Campus Summary"
        }
        meta={`Period: ${formatDateDMY(weekStart)} – ${formatDateDMY(weekEnd)}`}
      />

      {loading ? (
        <SkeletonCard rows={6} />
      ) : (
        <form noValidate onSubmit={submitWeekly} className="space-y-5">
          {/* 1. Week and numbers */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-5">
            <SectionHeading num={1} title="Week and numbers" />

            <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
              <label className="space-y-1 text-xs font-semibold text-[#18153A]">
                <span>From (Saturday)</span>
                <input
                  type="date"
                  aria-label="From Saturday date"
                  value={weekStart}
                  onChange={(e) => {
                    setHasPulled(false);
                    void loadWeek(e.target.value);
                  }}
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
                />
              </label>

              <div className="space-y-1 text-xs font-semibold text-[#18153A]">
                <span>To (Wednesday)</span>
                <div className="rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] px-3 py-2 text-xs font-semibold text-[#1B1361] tabular-nums">
                  {formatDateDMY(weekEnd)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#18153A]">Report mode</p>
              <div className="no-print inline-flex flex-wrap rounded-xl border border-[#D4D6E4] bg-[#F6F7FB] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setReportMode("standard")}
                  className={`rounded-lg px-3.5 py-1.5 transition ${
                    reportMode === "standard"
                      ? "bg-[#1B1361] text-white shadow-xs"
                      : "text-[#55536B] hover:text-[#1B1361]"
                  }`}
                >
                  Standard observation week
                </button>
                <button
                  type="button"
                  onClick={() => setReportMode("non_obs")}
                  className={`rounded-lg px-3.5 py-1.5 transition ${
                    reportMode === "non_obs"
                      ? "bg-[#C9A227] text-[#1B1361] shadow-xs"
                      : "text-[#55536B] hover:text-[#1B1361]"
                  }`}
                >
                  Non-observation / Executive summary
                </button>
              </div>
              <p className="text-[11px] text-[#55536B]">
                {reportMode === "non_obs"
                  ? "Executive Summary mode active: compiles non-observation daily visit notes without 0% scores."
                  : "Standard mode: pulls lesson counts, average scores, late buses, and teaching flags (auto-switches if only non-observation visits exist)."}
              </p>
            </div>

            <button
              type="button"
              disabled={pulling}
              onClick={() => void pullWeeklyNumbersAndNotes()}
              className="no-print flex w-full items-center justify-center gap-2 rounded-xl border border-[#1B1361]/25 bg-[#EEEDF7] px-4 py-2.5 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${pulling ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
              {pulling
                ? "Pulling this week's numbers and notes..."
                : hasPulled
                  ? "Updated ✓ Pull again to refresh"
                  : "Pull this week's numbers and notes"}
            </button>

            {computed ? (
              <div className="space-y-4">
                {reportMode === "standard" ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Lessons observed</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.lessonsObserved} / {computed.lessonsTarget ?? 15}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Average score</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.avgScorePct !== null ? `${computed.avgScorePct}%` : "0%"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Late buses</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.lateBuses}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Days reported</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.daysReported} / {computed.schoolDays ?? 5}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3 text-xs">
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Report type</p>
                      <p className="mt-1 font-semibold text-[#1B1361]">
                        Executive Summary (Non-Observation)
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Days reported</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.daysReported} / {computed.schoolDays ?? 5}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3">
                      <p className="text-[#55536B]">Daily visit notes</p>
                      <p className="mt-1 font-serif text-lg font-bold text-[#1B1361] tabular-nums">
                        {computed.dailyNotes.length} report(s)
                      </p>
                    </div>
                  </div>
                )}

                {computed.missingDays && computed.missingDays.length > 0 ? (
                  <p className="no-print text-xs font-medium text-[#B54708]">
                    No daily report logged yet for:{" "}
                    {computed.missingDays.map((d) => formatDateDMY(d)).join(", ")}
                  </p>
                ) : null}

                {computed.campusRows && computed.campusRows.length > 0 ? (
                  <div className="rounded-xl border border-[#E4E6F0] overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-[#FAFBFD] text-[#55536B] border-b border-[#E4E6F0]">
                        <tr>
                          <th className="py-2 px-3 text-left font-semibold">Campus</th>
                          <th className="py-2 px-3 text-right font-semibold">Visits</th>
                          <th className="py-2 px-3 text-right font-semibold">Late buses</th>
                          <th className="py-2 px-3 text-right font-semibold">Lessons</th>
                          <th className="py-2 px-3 text-right font-semibold">Average score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E6F0]">
                        {computed.campusRows.map((row) => (
                          <tr key={row.campus}>
                            <td className="py-2 px-3 font-medium text-[#18153A]">{row.campus}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{row.visits}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{row.lateBuses}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{row.lessons}</td>
                            <td className="py-2 px-3 text-right tabular-nums">
                              {row.avgScorePct !== null ? `${row.avgScorePct}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {computed.dailyNotes.length > 0 ? (
                  <details className="no-print rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-4 py-3 text-xs">
                    <summary className="cursor-pointer font-bold text-[#1B1361]">
                      Compiled daily visit notes ({computed.dailyNotes.length})
                    </summary>
                    <div className="mt-2 space-y-2">
                      {computed.dailyNotes.map((dn, idx) => (
                        <div key={idx} className="border-t border-[#E4E6F0] pt-2">
                          <span className="font-semibold text-[#18153A]">
                            {formatDateDMY(dn.date)} · {dn.campus}
                          </span>{" "}
                          — <span className="text-[#55536B]">{dn.notes || "No general notes"}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* 2. Operational overview */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading
              num={2}
              title={reportMode === "non_obs" ? "Executive summary" : "Operational overview"}
            />
            <textarea
              rows={5}
              required
              aria-label="Operational overview"
              value={operationalOverview}
              onChange={(e) => setOperationalOverview(e.target.value)}
              placeholder="Campuses visited, workshops held and operational highlights"
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm"
            />
            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={aiBusyField === "operationalOverview"}
                onClick={() =>
                  void draftWeeklyField(
                    "operationalOverview",
                    "Write a concise 3-4 sentence British English weekly executive operational overview strictly grounded in these verified figures and daily notes."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {aiBusyField === "operationalOverview" ? "Drafting..." : "Draft with AI"}
              </button>
              <span className="text-[11px] text-[#55536B]">
                AI drafts use only your report data. Read every draft before you submit, and never
                type learner names.
              </span>
            </div>
            {aiStatus?.target === "operationalOverview" ? <AiActionStatus status={aiStatus} /> : null}
          </section>

          {/* 3. Red flags and green flags */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
            <SectionHeading
              num={3}
              title="Red flags and green flags"
              subtitle="Pulled from the red and green flags you logged in your daily reports this week. A point logged on several days appears once, with its dates. Edit freely."
            />

            <div className="space-y-3">
              <label className="block space-y-1.5 text-xs font-semibold text-[#B42318]">
                <div className="flex items-center gap-2">
                  <span>Red flags</span>
                  {computed ? (
                    <span className="rounded-full bg-[#FEF3F2] px-2 py-0.5 text-[11px] font-semibold text-[#B42318] border border-[#F1B7B1]">
                      {computed.redFlagCount
                        ? `${computed.redFlagCount} from daily reports`
                        : "none logged this week"}
                    </span>
                  ) : null}
                </div>
                <textarea
                  rows={4}
                  value={redFlags}
                  onChange={(e) => setRedFlags(e.target.value)}
                  placeholder="Pull the week's numbers to fill this from your daily red flags"
                  className="w-full rounded-xl border border-[#F1B7B1] p-3 text-sm font-normal text-[#18153A]"
                />
              </label>

              <label className="block space-y-1.5 text-xs font-semibold text-[#24400A]">
                <div className="flex items-center gap-2">
                  <span>Green flags</span>
                  {computed ? (
                    <span className="rounded-full bg-[#EEF6E2] px-2 py-0.5 text-[11px] font-semibold text-[#24400A] border border-[#CFE5AE]">
                      {computed.greenFlagCount
                        ? `${computed.greenFlagCount} from daily reports`
                        : "none logged this week"}
                    </span>
                  ) : null}
                </div>
                <textarea
                  rows={4}
                  value={greenFlags}
                  onChange={(e) => setGreenFlags(e.target.value)}
                  placeholder="Pull the week's numbers to fill this from your daily green flags"
                  className="w-full rounded-xl border border-[#CFE5AE] p-3 text-sm font-normal text-[#18153A]"
                />
              </label>
            </div>
          </section>

          {/* 4. Issues and action plan (Grouped across the 4 categories) */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
            <SectionHeading
              num={4}
              title="Issues and action plan"
              subtitle={`When you pull the week's numbers, one row is created for each concern found in your daily reports, with a suggested action plan. Edit anything that is not right, remove rows that do not apply, or add your own. Every row becomes a tracked action item with an owner, due date and priority; it stays open (and is escalated to the HOD after ${actionOverdueDays} days) until closed.`}
            />

            <div className="space-y-4">
              {categories.map((cat) => {
                const catRows = newActions.filter((a) => a.category === cat);
                return (
                  <div
                    key={cat}
                    className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs font-bold text-[#1B1361]">{cat}</h3>
                        <span className="rounded-full bg-white border border-[#D4D6E4] px-2 py-0.5 text-[11px] font-semibold text-[#55536B]">
                          {catRows.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => addActionInCategory(cat)}
                        className="no-print inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Add item
                      </button>
                    </div>

                    {catRows.map((act) => (
                      <div
                        key={act.uid}
                        className={`rounded-xl border bg-white p-4 space-y-3 text-xs ${
                          act.safeguarding ? "border-[#F1B7B1]" : "border-[#E4E6F0]"
                        }`}
                      >
                        <div className="grid gap-3 sm:grid-cols-3">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Campus</span>
                            <select
                              value={act.campus}
                              onChange={(e) => updateAction(act.uid, { campus: e.target.value })}
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            >
                              <option value="">All / Cross-campus</option>
                              {campuses.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Issue title</span>
                            <input
                              type="text"
                              placeholder="e.g. Broken classroom locks"
                              value={act.issueTitle}
                              onChange={(e) =>
                                updateAction(act.uid, { issueTitle: e.target.value })
                              }
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Action title</span>
                            <input
                              type="text"
                              placeholder="e.g. Urgent repairs"
                              value={act.actionTitle}
                              onChange={(e) =>
                                updateAction(act.uid, { actionTitle: e.target.value })
                              }
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            />
                          </label>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">
                              Identified Issue (Red Flag) *
                            </span>
                            <textarea
                              rows={2}
                              required
                              value={act.issue}
                              onChange={(e) => updateAction(act.uid, { issue: e.target.value })}
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white p-2.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">
                              Action Plan &amp; Directive *
                            </span>
                            <textarea
                              rows={2}
                              required
                              value={act.actionPlan}
                              onChange={(e) =>
                                updateAction(act.uid, { actionPlan: e.target.value })
                              }
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white p-2.5"
                            />
                          </label>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Owner</span>
                            <select
                              value={act.ownerName}
                              onChange={(e) =>
                                updateAction(act.uid, { ownerName: e.target.value })
                              }
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            >
                              <option value="">Assigned officer</option>
                              {owners.map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Due date</span>
                            <input
                              type="date"
                              value={act.dueDate}
                              onChange={(e) => updateAction(act.uid, { dueDate: e.target.value })}
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#55536B]">Priority</span>
                            <select
                              value={act.priority}
                              onChange={(e) =>
                                updateAction(act.uid, {
                                  priority: e.target.value as "Low" | "Medium" | "High",
                                })
                              }
                              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                            >
                              <option value="High">High</option>
                              <option value="Medium">Medium</option>
                              <option value="Low">Low</option>
                            </select>
                          </label>
                        </div>

                        <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {act.aiSuggested ? (
                              <span className="rounded-full border border-[#E9D796] bg-[#FDF8E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5D0B]">
                                Suggested — review and edit
                              </span>
                            ) : (
                              <span className="rounded-full bg-[#EEF6E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#24400A]">
                                Ready to log
                              </span>
                            )}
                            <label className="inline-flex items-center gap-1.5 font-semibold text-[#B42318]">
                              <input
                                type="checkbox"
                                checked={act.safeguarding}
                                onChange={(e) =>
                                  updateAction(act.uid, { safeguarding: e.target.checked })
                                }
                              />
                              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Safeguarding
                            </label>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setNewActions((prev) => prev.filter((r) => r.uid !== act.uid))
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#B42318] hover:bg-[#FEF3F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 5. Follow-up on earlier action plans */}
          <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeading
                num={5}
                title="Follow-up on earlier action plans"
                subtitle={
                  openEarlier.length === 0
                    ? "Pull the week's numbers to see your open action items from earlier weeks."
                    : "Earlier weeks only (overdue items first). Mark items closed once resolved."
                }
              />
              {openEarlier.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setClosingTarget({ mode: "all" });
                    setClosureNote("");
                  }}
                  className="rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2]"
                >
                  Close all ({openEarlier.length})
                </button>
              ) : null}
            </div>

            {closingTarget ? (
              <div className="rounded-xl border border-[#CFCDE0] bg-[#FAFBFD] p-4 space-y-3 text-xs">
                <p className="font-bold text-[#1B1361]">
                  {closingTarget.mode === "all"
                    ? `Close all ${openEarlier.length} open earlier action item(s)`
                    : "Close this action item"}
                </p>
                <input
                  type="text"
                  value={closureNote}
                  onChange={(e) => setClosureNote(e.target.value)}
                  placeholder="Optional closure note (what action was completed?)"
                  className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={closingBusy}
                    onClick={() => void confirmCloseEarlier()}
                    className="rounded-xl bg-[#1B1361] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {closingBusy ? "Closing..." : "Confirm close"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClosingTarget(null);
                      setClosureNote("");
                    }}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#55536B]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {openEarlier.length === 0 ? (
              <p className="text-xs italic text-[#55536B]">
                No open action items from earlier weeks.
              </p>
            ) : (
              <div className="space-y-2.5">
                {openEarlier.map((act) => (
                  <div
                    key={act.id}
                    className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                      act.overdue
                        ? "border-[#F1B7B1] bg-[#FEF3F2]/50"
                        : "border-[#E4E6F0] bg-[#FAFBFD]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#1B1361]">{act.category}</span>
                        {act.campus ? (
                          <span className="text-[#55536B]">· {act.campus}</span>
                        ) : null}
                        {act.weekEnd ? (
                          <span className="text-[#55536B]">
                            (week ending {formatDateDMY(act.weekEnd)})
                          </span>
                        ) : null}
                      </div>
                      {act.overdue ? (
                        <StatusBadge label={`OVERDUE · ${act.ageDays}d`} tone="red" />
                      ) : (
                        <StatusBadge label={`Open · ${act.ageDays}d`} tone="amber" />
                      )}
                    </div>
                    <p className="text-[#18153A]">
                      <strong>Issue:</strong> {act.issue || act.issueTitle}
                    </p>
                    {act.actionPlan ? (
                      <p className="text-[#55536B]">
                        <strong>Action:</strong> {act.actionPlan}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#55536B]">
                        Owner: {act.ownerName} · Due: {act.dueDate ? formatDateDMY(act.dueDate) : "—"}{" "}
                        · Priority: {act.priority}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setClosingTarget({ mode: "single", id: act.id });
                          setClosureNote("");
                        }}
                        className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        Mark closed
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. Teaching trends and training needs */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
            <SectionHeading
              num={6}
              title="Teaching trends and training needs"
              subtitle={
                reportMode === "non_obs"
                  ? "Optional in Executive Summary mode."
                  : undefined
              }
            />

            <div className="space-y-4">
              <div className="space-y-1.5 text-xs font-semibold">
                <span>Systemic weaknesses</span>
                <textarea
                  rows={3}
                  value={systemicWeaknesses}
                  onChange={(e) => setSystemicWeaknesses(e.target.value)}
                  placeholder="e.g. Little differentiation; low learner participation"
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
                <button
                  type="button"
                  disabled={aiBusyField === "systemicWeaknesses"}
                  onClick={() =>
                    void draftWeeklyField(
                      "systemicWeaknesses",
                      "Summarise cross-campus or recurring systemic instructional/operational weaknesses in clear British English bullet points."
                    )
                  }
                  className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {aiBusyField === "systemicWeaknesses" ? "Drafting..." : "Draft with AI"}
                </button>
                {aiStatus?.target === "systemicWeaknesses" ? (
                  <AiActionStatus status={aiStatus} />
                ) : null}
              </div>

              <label className="block space-y-1.5 text-xs font-semibold">
                <span>Training held this week</span>
                <textarea
                  rows={3}
                  value={trainingConducted}
                  onChange={(e) => setTrainingConducted(e.target.value)}
                  placeholder="Workshops and coaching sessions"
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
              </label>

              <div className="space-y-1.5 text-xs font-semibold">
                <span>Recommendations *</span>
                <textarea
                  rows={3}
                  required
                  value={recommendations}
                  onChange={(e) => setRecommendations(e.target.value)}
                  placeholder="Next steps for professional development"
                  className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm font-normal"
                />
                <button
                  type="button"
                  disabled={aiBusyField === "recommendations"}
                  onClick={() =>
                    void draftWeeklyField(
                      "recommendations",
                      "Write 3-5 clear, actionable strategic recommendations for next week in British English based strictly on the weekly data and daily notes."
                    )
                  }
                  className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {aiBusyField === "recommendations" ? "Drafting..." : "Draft with AI"}
                </button>
                {aiStatus?.target === "recommendations" ? (
                  <AiActionStatus status={aiStatus} />
                ) : null}
              </div>
            </div>
          </section>

          {/* 7. Pacing and curriculum */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading num={7} title="Pacing and curriculum" />
            <textarea
              rows={3}
              aria-label="Pacing and curriculum"
              value={pacingCurriculum}
              onChange={(e) => setPacingCurriculum(e.target.value)}
              placeholder="Syllabus coverage, schemes of work, lesson plans and records of work"
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm"
            />
          </section>

          {/* 8. Commendations */}
          <section className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading num={8} title="Commendations" />
            <textarea
              rows={4}
              aria-label="Commendations"
              value={commendations}
              onChange={(e) => setCommendations(e.target.value)}
              placeholder="Teachers and sections who did well, and what they did"
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-sm"
            />
            <div className="no-print space-y-1.5">
              <button
                type="button"
                disabled={aiBusyField === "commendations"}
                onClick={() =>
                  void draftWeeklyField(
                    "commendations",
                    "Summarise genuine strengths, positive practices, and commendations grounded in the green flags and daily visit notes in British English."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {aiBusyField === "commendations" ? "Drafting..." : "Draft with AI"}
              </button>
              <p className="text-[11px] text-[#55536B]">
                Commendation drafts may mention high-scoring staff; other AI drafts scrub personal
                names before sending.
              </p>
              {aiStatus?.target === "commendations" ? <AiActionStatus status={aiStatus} /> : null}
            </div>
          </section>

          {/* 9. Polish the whole report */}
          <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
            <SectionHeading
              num={9}
              title="Polish the whole report"
              subtitle="Rewrites every section above (overview, weaknesses, recommendation, pacing, commendations) into one cohesive report built from this week's daily reports. Pull the week's numbers first."
            />

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={draftingFull || polishing}
                onClick={() => void draftFullWeeklyWithAi()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CFCDE0] bg-white px-4 py-2.5 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                {draftingFull ? "Drafting full report with AI..." : "Draft full report with AI"}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={polishing || draftingFull}
                  onClick={() => void polishFullWeeklyWithAi()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#E2E0F2] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {polishing ? "Polishing narrative fields..." : "Polish Full Report with AI"}
                </button>
                {prevSnapshot ? (
                  <button
                    type="button"
                    onClick={() => {
                      restoreSnapshot(prevSnapshot);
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
                Polishes your current editable narrative fields in place with strict fact-lock (no
                numbers, dates, names, or ratings changed) so you can review before submitting.
              </p>
            </div>
          </section>

          {/* Bottom Bar: Save draft · Clear · Submit weekly report */}
          <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-3">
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
            {confirmClear ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#B42318]">
                  Clear all narrative boxes and unsaved action drafts in this form?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearFormFields}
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
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8BBD42] px-5 py-2.5 text-xs font-extrabold text-[#24400A] hover:brightness-95 disabled:opacity-50"
              >
                <CalendarCheck className="h-4 w-4" strokeWidth={1.75} />
                {submitting ? "Saving weekly report..." : "Submit weekly report"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Historical Weekly Reports Table (3 visible by default, collapsible) */}
      <section className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Submitted weekly reports ({reports.length})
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
            title="No weekly reports yet"
            description="Complete sections 1–9 above to file this week's compilation."
          />
        ) : (
          <div className="space-y-3">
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
                  {(showAllSubmitted ? reports.slice(0, 30) : reports.slice(0, 3)).map((r) => (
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
