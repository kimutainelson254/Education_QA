"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileImage,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle } from "@/lib/qa/print";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import {
  EmptyState,
  PdfLink,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  UxErrorBanner,
} from "./ui/feedback";
import { SchoolClosedBanner } from "./ui/school-closed-banner";

interface WorkplanRow {
  id: string;
  officerName: string | null;
  officerEmail: string | null;
  section: string | null;
  workDate: string | null;
  dayName: string | null;
  location: string | null;
  campus: string | null;
  sectionVisited: string | null;
  focusNotes: string | null;
  source: string | null;
  fileUrl: string | null;
}

interface DepartmentOfficer {
  name: string;
  email: string;
  role: string;
  section: string;
  isMe: boolean;
}

type PrepareTab = "edit" | "builder" | "upload";

function addDaysLocal(iso: string, delta: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function shortDayName(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return names[dow] || "";
}

export function WorkplansWorkspace() {
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [officers, setOfficers] = useState<DepartmentOfficer[]>([]);
  const [currentUser, setCurrentUser] = useState<{ name: string; email: string; role: string } | null>(
    null
  );
  const [canBuild, setCanBuild] = useState(false);
  const [canEditAll, setCanEditAll] = useState(false);
  const [campuses, setCampuses] = useState<Array<{ name: string; sections: string[] }>>([]);
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);
  const [closedDays, setClosedDays] = useState<Record<string, string>>({});
  const [partialDays, setPartialDays] = useState<Record<string, string>>({});
  const [weekSchoolDays, setWeekSchoolDays] = useState<number>(5);
  const [rows, setRows] = useState<WorkplanRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Prepare Workplan modal/drawer state
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PrepareTab>("edit");

  // Tab 1: Edit day assignment
  const [editOfficerEmail, setEditOfficerEmail] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editLocation, setEditLocation] = useState("New Hargeisa Campus");
  const [editCampus, setEditCampus] = useState("New Hargeisa Campus");
  const [editSection, setEditSection] = useState("");
  const [editFocus, setEditFocus] = useState("");

  // Tab 2: Monthly builder
  const [buildMonth, setBuildMonth] = useState("");
  const [actStart, setActStart] = useState("");
  const [actEnd, setActEnd] = useState("");
  const [actType, setActType] = useState("no_obs_campus");
  const [actLabel, setActLabel] = useState("");
  const [activities, setActivities] = useState<
    Array<{ startDate: string; endDate: string; activityType: string; label: string }>
  >([]);
  const [clearMonthOpen, setClearMonthOpen] = useState(false);
  const [clearIncludeManual, setClearIncludeManual] = useState(false);
  const [monthlyPrintData, setMonthlyPrintData] = useState<{
    month: string;
    days: string[];
    rows: WorkplanRow[];
    closedDays: Record<string, string>;
    partialDays: Record<string, string>;
    activities: Array<{ startDate: string; endDate: string; activityType: string; label: string }>;
  } | null>(null);

  // Tab 3: Upload workplan (PDF, Image, or Word)
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDate, setUploadDate] = useState("");
  const [uploadCampus, setUploadCampus] = useState("Main Office");
  const [uploadResult, setUploadResult] = useState<{
    fileUrl: string;
    fileName: string;
    fileKind?: string;
    extractedText?: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(
    async (ws?: string) => {
      setLoading(true);
      setErrorMsg("");
      try {
        const qs = ws ? `?weekStart=${encodeURIComponent(ws)}` : "";
        const res = await fetch(`/api/workplans${qs}`);
        const json = (await res.json()) as {
          weekStart?: string;
          weekEnd?: string;
          today?: string;
          month?: string;
          days?: string[];
          currentUser?: { name: string; email: string; role: string };
          officers?: DepartmentOfficer[];
          canBuild?: boolean;
          canEditAll?: boolean;
          campuses?: Array<{ name: string; sections: string[] }>;
          closureStatus?: SchoolClosureStatus;
          closedDays?: Record<string, string>;
          partialDays?: Record<string, string>;
          weekSchoolDays?: number;
          activities?: Array<{ startDate: string; endDate: string; activityType: string; label: string }>;
          rows?: WorkplanRow[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Could not load workplans.");
        if (json.weekStart) setWeekStart(json.weekStart);
        if (json.weekEnd) setWeekEnd(json.weekEnd);
        if (json.today) {
          setToday(json.today);
          if (!editDate) setEditDate(json.today);
          if (!uploadDate) setUploadDate(json.today);
        }
        if (json.month) {
          setMonth(json.month);
          if (!buildMonth) setBuildMonth(json.month);
        }
        if (json.currentUser) {
          setCurrentUser(json.currentUser);
          if (!editOfficerEmail) setEditOfficerEmail(json.currentUser.email);
        }
        setDays(json.days || []);
        setOfficers(json.officers || []);
        setCanBuild(Boolean(json.canBuild));
        setCanEditAll(Boolean(json.canEditAll));
        setCampuses(json.campuses || []);
        setClosureStatus(json.closureStatus || null);
        setClosedDays(json.closedDays || {});
        setPartialDays(json.partialDays || {});
        if (typeof json.weekSchoolDays === "number") setWeekSchoolDays(json.weekSchoolDays);
        setActivities(json.activities || []);
        setRows(json.rows || []);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not load workplans.");
      } finally {
        setLoading(false);
      }
    },
    [editDate, uploadDate, buildMonth, editOfficerEmail]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  // Index schedule rows cleanly by officer key (email or normalized name) -> workDate -> WorkplanRow
  const matrixIndex = useMemo(() => {
    const byOfficerDay = new Map<string, Map<string, WorkplanRow>>();
    for (const officer of officers) {
      const oEmail = officer.email.trim().toLowerCase();
      const oName = officer.name.trim().toLowerCase();
      const dayMap = new Map<string, WorkplanRow>();
      for (const r of rows) {
        if (!r.workDate) continue;
        const rEmail = (r.officerEmail || "").trim().toLowerCase();
        const rName = (r.officerName || "").trim().toLowerCase();
        const matches =
          (oEmail && rEmail && oEmail === rEmail) || (oName && rName && oName === rName);
        if (matches) {
          // Prefer App edits over imported rows if duplicates share the exact date
          const existing = dayMap.get(r.workDate);
          if (!existing || r.source === "App" || r.fileUrl) {
            dayMap.set(r.workDate, r);
          }
        }
      }
      byOfficerDay.set(officer.email || officer.name, dayMap);
    }
    return byOfficerDay;
  }, [officers, rows]);

  const isMainOffice = editCampus.trim().toLowerCase() === "main office";

  const selectedCampusSections = useMemo(() => {
    if (isMainOffice) return [];
    const found = campuses.find((c) => c.name === editCampus);
    return found?.sections || ["KG", "Lower Primary", "Upper Primary", "Secondary"];
  }, [editCampus, isMainOffice, campuses]);

  function openCellEditor(officer: DepartmentOfficer, dayIso: string, existing?: WorkplanRow) {
    setActiveTab("edit");
    setEditOfficerEmail(officer.email || currentUser?.email || "");
    setEditDate(dayIso);
    const campusVal = existing?.campus || existing?.location || "New Hargeisa Campus";
    const mainOffice = campusVal.trim().toLowerCase() === "main office";
    setEditCampus(campusVal);
    setEditLocation(campusVal);
    setEditSection(mainOffice ? "" : existing?.sectionVisited || "");
    setEditFocus(
      existing?.focusNotes || (mainOffice ? "Office Work" : "")
    );
    setErrorMsg("");
    setPrepareOpen(true);
  }

  function openPrepareModal(tab: PrepareTab = "edit") {
    setActiveTab(tab);
    if (tab === "edit") {
      if (!editDate) setEditDate(today || weekStart);
      if (!editOfficerEmail && currentUser?.email) setEditOfficerEmail(currentUser.email);
    } else if (tab === "upload") {
      if (!uploadDate) setUploadDate(today || weekStart);
    }
    setErrorMsg("");
    setPrepareOpen(true);
  }

  async function saveDaySlot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/workplans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_slot",
          workDate: editDate,
          location: editLocation || editCampus,
          campus: editCampus,
          sectionVisited: editSection,
          focusNotes: editFocus,
          officerEmail: canEditAll && editOfficerEmail ? editOfficerEmail : undefined,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save day assignment.");
      setNotice(json.message || "Workplan updated.");
      setPrepareOpen(false);
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save day assignment.");
    } finally {
      setBusy(false);
    }
  }

  async function generateMonthPlan() {
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/workplans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_month",
          month: buildMonth || month,
          activities,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not generate monthly workplan.");
      setNotice(json.message || "Generated monthly workplan.");
      setPrepareOpen(false);
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Workplan builder failed.");
    } finally {
      setBusy(false);
    }
  }

  async function clearMonthPlan() {
    const targetMonth = buildMonth || month;
    if (!targetMonth) return;
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/workplans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clear_month",
          month: targetMonth,
          includeManual: clearIncludeManual,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not clear monthly workplan.");
      setClearMonthOpen(false);
      setClearIncludeManual(false);
      setActivities([]);
      setNotice(json.message || `Cleared schedule for ${targetMonth}.`);
      setPrepareOpen(false);
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not clear monthly workplan.");
    } finally {
      setBusy(false);
    }
  }

  function fillFirstWeekPreset() {
    const ym = buildMonth || month;
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    const firstIso = `${ym}-01`;
    const firstDow = new Date(`${firstIso}T00:00:00Z`).getUTCDay();
    // Skip Fri (5) & Thu (4) if month opens on weekend; start on first Sat..Wed
    let startOffset = 0;
    if (firstDow === 4) startOffset = 2; // Thu -> Sat
    else if (firstDow === 5) startOffset = 1; // Fri -> Sat
    const startDate = addDaysLocal(firstIso, startOffset);
    // Find the Wednesday ending that first active week
    let endDate = startDate;
    for (let i = 0; i < 6; i++) {
      const cand = addDaysLocal(startDate, i);
      if (new Date(`${cand}T00:00:00Z`).getUTCDay() === 3) {
        endDate = cand;
        break;
      }
      endDate = cand;
    }
    setActStart(startDate);
    setActEnd(endDate);
    if (!actLabel.trim()) setActLabel("Week 1 Orientation & Planning");
    if (actType !== "no_obs_campus" && actType !== "no_obs_office") {
      setActType("no_obs_campus");
    }
  }

  async function downloadMonthlyWorkplan(format: "pdf" | "csv") {
    const targetMonth = buildMonth || month;
    if (!/^\d{4}-\d{2}$/.test(targetMonth)) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/workplans?mode=month&month=${encodeURIComponent(targetMonth)}`
      );
      const json = (await res.json()) as {
        month?: string;
        days?: string[];
        rows?: WorkplanRow[];
        closedDays?: Record<string, string>;
        partialDays?: Record<string, string>;
        activities?: Array<{ startDate: string; endDate: string; activityType: string; label: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load monthly workplan.");
      const mDays = json.days || [];
      const mRows = json.rows || [];
      const mClosed = json.closedDays || {};
      const mPartial = json.partialDays || {};
      const mActs = json.activities || [];

      if (format === "csv") {
        const header = [
          "Date",
          "Day",
          "Officer",
          "Campus / Location",
          "Section",
          "Status / Notes",
          "Source",
        ];
        const rowByDate = new Map<string, WorkplanRow[]>();
        for (const r of mRows) {
          if (!r.workDate) continue;
          const list = rowByDate.get(r.workDate) || [];
          list.push(r);
          rowByDate.set(r.workDate, list);
        }
        const esc = (v: string) => `"${String(v || "").replace(/"/g, '""')}"`;
        const lines = [header.map(esc).join(",")];
        for (const dIso of mDays) {
          const dayRows = rowByDate.get(dIso) || [];
          const act = mActs.find((a) => dIso >= a.startDate && dIso <= a.endDate);
          if (dayRows.length === 0) {
            lines.push(
              [
                formatDateDMY(dIso),
                shortDayName(dIso),
                "",
                mClosed[dIso] ? "Closed" : "Unscheduled",
                "",
                mClosed[dIso] || mPartial[dIso] || act?.label || "",
                "",
              ]
                .map(esc)
                .join(",")
            );
          } else {
            for (const r of dayRows) {
              lines.push(
                [
                  formatDateDMY(dIso),
                  shortDayName(dIso),
                  r.officerName || "",
                  r.campus || r.location || "",
                  r.sectionVisited || "",
                  r.focusNotes || mPartial[dIso] || "",
                  r.source || "",
                ]
                  .map(esc)
                  .join(",")
              );
            }
          }
        }
        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ELM QA Monthly Workplan ${targetMonth}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        flushSync(() => {
          setMonthlyPrintData({
            month: targetMonth,
            days: mDays,
            rows: mRows,
            closedDays: mClosed,
            partialDays: mPartial,
            activities: mActs,
          });
        });
        printWithTitle(`ELM QA Monthly Workplan ${targetMonth}`, "landscape");
        window.setTimeout(() => setMonthlyPrintData(null), 500);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not export monthly workplan.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadWorkplanFile(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) {
      setErrorMsg("Choose a PDF, image, or document workplan file before uploading.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("workDate", uploadDate || editDate || weekStart);
      fd.append("campus", uploadCampus || "Main Office");
      const res = await fetch("/api/workplans", { method: "POST", body: fd });
      const json = (await res.json()) as {
        fileUrl?: string;
        fileName?: string;
        fileKind?: string;
        extractedText?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not upload workplan file.");
      setUploadResult(
        json.fileUrl
          ? {
              fileUrl: json.fileUrl,
              fileName: json.fileName || uploadFile.name,
              fileKind: json.fileKind,
              extractedText: json.extractedText,
            }
          : null
      );
      setUploadFile(null);
      setNotice(json.message || "Workplan file uploaded.");
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Workplan upload failed.");
    } finally {
      setBusy(false);
    }
  }

  const todayInWeek = Boolean(today && days.includes(today));

  const workplanPdfName =
    weekStart && weekEnd
      ? `ELM_QA_Workplan_${formatDateDMY(weekStart).replace(/\//g, "-")}_to_${formatDateDMY(weekEnd).replace(/\//g, "-")}`
      : "ELM_QA_Workplan";

  return (
    <div className="space-y-5 print:space-y-3">
      <PrintOrientation orientation="landscape" />

      {/* Official ELM International Schools Letterhead (PDF / Print export only) */}
      <PrintLetterhead
        title={
          monthlyPrintData
            ? `Monthly QA Workplan (${monthlyPrintData.month})`
            : "Weekly Workplans & Team Schedule"
        }
        subtitle={
          monthlyPrintData
            ? "Full-month Sat–Thu observation and QA operations schedule"
            : weekStart && weekEnd
              ? `Week: Sat ${formatDateDMY(weekStart)} – Thu ${formatDateDMY(weekEnd)}`
              : undefined
        }
        meta={today ? `Printed ${formatDateDMY(today)}` : undefined}
      />

      {monthlyPrintData ? (
        <div className="hidden print:block space-y-4">
          {monthlyPrintData.activities.length > 0 ? (
            <div className="rounded-lg border border-[#D4D6E4] p-2.5 text-[11px]">
              <strong>Month activities:</strong>{" "}
              {monthlyPrintData.activities
                .map(
                  (a) =>
                    `${a.label} (${formatDateDMY(a.startDate)} – ${formatDateDMY(a.endDate)})`
                )
                .join(" · ")}
            </div>
          ) : null}
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b-2 border-[#1B1361] bg-[#FAFBFD] text-left text-[#1B1361]">
                <th className="p-2">Date</th>
                <th className="p-2">Day</th>
                <th className="p-2">Officer</th>
                <th className="p-2">Campus / Location</th>
                <th className="p-2">Section</th>
                <th className="p-2">Focus / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {monthlyPrintData.days
                .filter((dIso) => new Date(`${dIso}T00:00:00Z`).getUTCDay() !== 5)
                .map((dIso) => {
                  const dayRows = monthlyPrintData.rows.filter((r) => r.workDate === dIso);
                  const closedNote = monthlyPrintData.closedDays[dIso];
                  const partialNote = monthlyPrintData.partialDays[dIso];
                  if (dayRows.length === 0) {
                    return (
                      <tr key={dIso} className={closedNote ? "bg-[#F3F5FA]" : ""}>
                        <td className="p-2 tabular-nums font-semibold">{formatDateDMY(dIso)}</td>
                        <td className="p-2">{shortDayName(dIso)}</td>
                        <td className="p-2 text-[#55536B]">—</td>
                        <td className="p-2 font-semibold text-[#55536B]">
                          {closedNote ? "Closed" : "Unscheduled"}
                        </td>
                        <td className="p-2">—</td>
                        <td className="p-2 text-[#55536B]">{closedNote || partialNote || ""}</td>
                      </tr>
                    );
                  }
                  return dayRows.map((r, idx) => (
                    <tr key={`${dIso}-${idx}`}>
                      <td className="p-2 tabular-nums font-semibold">{formatDateDMY(dIso)}</td>
                      <td className="p-2">{shortDayName(dIso)}</td>
                      <td className="p-2 font-semibold">{r.officerName || ""}</td>
                      <td className="p-2 font-bold text-[#1B1361]">
                        {r.campus || r.location || ""}
                      </td>
                      <td className="p-2">{r.sectionVisited || ""}</td>
                      <td className="p-2">{r.focusNotes || partialNote || ""}</td>
                    </tr>
                  ));
                })}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Header & Primary Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Workplans &amp; Team Schedule
            </h1>
          </div>
          <p className="text-sm text-[#55536B] tabular-nums">
            {weekStart && weekEnd
              ? `Sat ${formatDateDMY(weekStart)} – Thu ${formatDateDMY(weekEnd)} (${days.length} days)`
              : "Loading schedule..."}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {/* Week switcher */}
          <div className="inline-flex items-center rounded-xl border border-[#D4D6E4] bg-white p-0.5 text-xs font-semibold text-[#1B1361]">
            <button
              type="button"
              onClick={() => weekStart && void load(addDaysLocal(weekStart, -7))}
              title="Previous week"
              aria-label="Previous week"
              className="rounded-lg p-1.5 hover:bg-[#EEEDF7]"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => void load(today || undefined)}
              className="rounded-lg px-2.5 py-1 hover:bg-[#EEEDF7]"
            >
              This week
            </button>
            <button
              type="button"
              onClick={() => weekStart && void load(addDaysLocal(weekStart, 7))}
              title="Next week"
              aria-label="Next week"
              className="rounded-lg p-1.5 hover:bg-[#EEEDF7]"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <input
            type="date"
            aria-label="Jump to week containing date"
            value={weekStart}
            onChange={(e) => void load(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          />

          <button
            type="button"
            onClick={() => {
              setMonthlyPrintData(null);
              printWithTitle(workplanPdfName, "landscape");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Week PDF
          </button>

          {canBuild ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void downloadMonthlyWorkplan("pdf")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Month PDF
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => openPrepareModal("edit")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <CalendarPlus className="h-4 w-4" strokeWidth={1.75} />
            Prepare Workplan
          </button>
        </div>
      </div>

      {notice ? (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg && !prepareOpen ? (
        <UxErrorBanner title="Workplan error." reason={errorMsg} />
      ) : null}

      {!loading && (closureStatus?.isClosed || closureStatus?.isPartial || weekSchoolDays === 0) ? (
        <SchoolClosedBanner
          status={
            closureStatus?.isClosed || closureStatus?.isPartial
              ? closureStatus
              : {
                  isClosed: true,
                  kind: "holiday",
                  label: "Schools closed this week",
                  title: "Schools closed during this week",
                  detail: "",
                  reopensOn: null,
                }
          }
          userRole={currentUser?.role}
          isHod={canEditAll}
        />
      ) : null}

      {/* Compact "Where the department is today" quick bar when viewing current week */}
      {!loading && todayInWeek && officers.length > 0 ? (
        closureStatus?.isClosed ? (
          <div className="no-print rounded-2xl border border-[#CBD7EB] bg-[#F4F7FC] px-4 py-2.5 flex items-center gap-2 text-xs text-[#1B1361]">
            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span>
              <strong>Today ({shortDayName(today)} {formatDateDMY(today)}):</strong>{" "}
              Schools closed ({closureStatus.label || "Break"})
            </span>
          </div>
        ) : (
        <div className="no-print rounded-2xl border border-[#CFE5AE] bg-[#F4F9ED] px-4 py-3 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#24400A] shrink-0">
            <MapPin className="h-3.5 w-3.5" strokeWidth={2} />
            Today ({shortDayName(today)} {formatDateDMY(today)}):
          </span>
          <div className="flex flex-wrap gap-2">
            {officers.map((officer) => {
              const row = matrixIndex.get(officer.email || officer.name)?.get(today);
              return (
                <button
                  key={officer.email || officer.name}
                  type="button"
                  onClick={() => {
                    if (officer.isMe || canEditAll) {
                      openCellEditor(officer, today, row);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-left transition-colors ${
                    officer.isMe
                      ? "border-[#8BBD42] bg-white font-semibold text-[#1B1361]"
                      : "border-[#D9E8C4] bg-white/85 text-[#18153A]"
                  } ${officer.isMe || canEditAll ? "hover:border-[#1B1361] cursor-pointer" : "cursor-default"}`}
                >
                  <span className="font-bold">
                    {officer.name}
                    {officer.isMe ? " (You)" : ""}:
                  </span>
                  <span className="text-[#55536B]">
                    {row ? row.campus || row.location || "Scheduled" : "Not set"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        )
      ) : null}

      {/* Main Weekly Matrix (Hero Table) */}
      {loading ? (
        <SkeletonCard rows={6} />
      ) : officers.length === 0 ? (
        <EmptyState
          title="No department officers found"
          description="Click Prepare Workplan above to schedule days or build your monthly plan."
        />
      ) : (
        <div className={`print-scroll-visible overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm print:rounded-none print:shadow-none ${monthlyPrintData ? "print:hidden" : ""}`}>
          <table className="print-table-fit w-full min-w-[780px] lg:min-w-0 text-xs print:text-[12px] border-collapse">
            <thead>
              <tr className="border-b border-[#E4E6F0] bg-[#FAFBFD] text-left">
                <th className="sticky left-0 z-10 w-36 print:w-[14%] bg-[#FAFBFD] p-3 print:p-2.5 font-serif text-xs print:text-[13px] font-bold text-[#1B1361] border-r border-[#E4E6F0]">
                  Officer
                </th>
                {days.map((dayIso) => {
                  const isToday = dayIso === today;
                  const closedReason = closedDays[dayIso];
                  const partialReason = partialDays[dayIso];
                  return (
                    <th
                      key={dayIso}
                      className={`p-3.5 print:p-2.5 align-top border-r last:border-r-0 border-[#E4E6F0] ${
                        closedReason
                          ? "bg-[#F3F5FA] print:bg-[#FAFBFD]"
                          : partialReason
                            ? "bg-[#FEFBF0] print:bg-[#FAFBFD]"
                            : isToday
                              ? "bg-[#F2F8EC] print:bg-[#FAFBFD]"
                              : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`font-serif text-sm print:text-[13px] font-bold ${
                            closedReason
                              ? "text-[#475569] print:text-[#1B1361]"
                              : isToday
                                ? "text-[#2F6B17] print:text-[#1B1361]"
                                : "text-[#1B1361]"
                          }`}
                        >
                          {shortDayName(dayIso)}
                        </span>
                        {closedReason ? (
                          <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-bold text-[#475569]">
                            Closed
                          </span>
                        ) : partialReason ? (
                          <span className="rounded-full border border-[#E9D796] bg-white px-2 py-0.5 text-[10px] font-bold text-[#7A5D0B]">
                            Partial
                          </span>
                        ) : isToday ? (
                          <span className="no-print rounded-full bg-[#8BBD42] px-2 py-0.5 text-[10px] font-extrabold text-[#24400A]">
                            Today
                          </span>
                        ) : null}
                      </div>
                      <p
                        className={`mt-0.5 text-[11px] print:text-[11px] font-semibold tabular-nums ${
                          closedReason
                            ? "text-[#64748B]"
                            : isToday
                              ? "text-[#2F6B17] print:text-[#374151]"
                              : "text-[#55536B]"
                        }`}
                      >
                        {formatDateDMY(dayIso)}
                      </p>
                      {closedReason || partialReason ? (
                        <p className="mt-0.5 text-[10px] font-medium text-[#64748B] truncate" title={closedReason || partialReason}>
                          {closedReason || partialReason}
                        </p>
                      ) : null}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {officers.map((officer) => {
                const dayMap = matrixIndex.get(officer.email || officer.name);
                const editableRow = officer.isMe || canEditAll;
                return (
                  <tr
                    key={officer.email || officer.name}
                    className={`print-avoid-break ${
                      officer.isMe ? "bg-[#FCFDFE] print:bg-white" : "hover:bg-[#FAFBFD]"
                    }`}
                  >
                    <td
                      className={`sticky left-0 z-10 p-3 print:p-2.5 align-top border-r border-[#E4E6F0] ${
                        officer.isMe ? "bg-[#FCFDFE] print:bg-white" : "bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#18153A] text-sm print:text-[13px] leading-snug">
                          {officer.name}
                        </span>
                        {officer.isMe ? (
                          <span className="no-print rounded-full border border-[#CFE5AE] bg-[#EEF6E2] px-2 py-0.5 text-[10px] font-extrabold text-[#24400A]">
                            You
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] print:text-[11px] text-[#55536B]">
                        {officer.role === "HOD" ? "Head of QA" : officer.section || officer.role}
                      </p>
                    </td>

                    {days.map((dayIso) => {
                      const slot = dayMap?.get(dayIso);
                      const isToday = dayIso === today;
                      const closedReason = closedDays[dayIso];
                      const isOffice =
                        (slot?.campus || slot?.location || "").toLowerCase().includes("office");

                      return (
                        <td
                          key={dayIso}
                          className={`group p-2.5 print:p-2 align-top border-r last:border-r-0 border-[#E4E6F0] min-w-[112px] lg:min-w-0 ${
                            closedReason
                              ? "bg-[#F8FAFC] print:bg-white"
                              : isToday
                                ? "bg-[#F4F9EE]/75 print:bg-white"
                                : ""
                          }`}
                        >
                          {slot ? (
                            <div className="space-y-1 print:space-y-1">
                              <div className="flex items-start justify-between gap-1.5">
                                <span
                                  className={`font-bold leading-snug print:text-[12.5px] ${
                                    isOffice ? "text-[#374151]" : "text-[#1B1361]"
                                  }`}
                                >
                                  {slot.campus || slot.location || "Scheduled"}
                                </span>
                                {editableRow ? (
                                  <button
                                    type="button"
                                    onClick={() => openCellEditor(officer, dayIso, slot)}
                                    className={`no-print shrink-0 inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-2 py-0.5 text-[10px] font-bold text-[#1B1361] hover:bg-[#EEEDF7] ${
                                      officer.isMe
                                        ? "opacity-100"
                                        : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                                    } transition-opacity`}
                                  >
                                    <Pencil className="h-2.5 w-2.5" strokeWidth={2} />
                                    Edit
                                  </button>
                                ) : null}
                              </div>

                              {slot.sectionVisited ? (
                                <p className="text-[11px] print:text-[11.5px] font-semibold text-[#55536B] print:text-[#374151]">
                                  {slot.sectionVisited}
                                </p>
                              ) : null}

                              {slot.focusNotes ? (
                                <p className="text-[11px] print:text-[11.5px] leading-relaxed print:leading-snug text-[#4B5563] print:text-[#1F2937] break-words">
                                  {slot.focusNotes}
                                </p>
                              ) : null}
                            </div>
                          ) : closedReason ? (
                            <div className="flex items-center justify-between gap-1.5 text-[11px] text-[#64748B]">
                              <span className="font-medium">No school</span>
                              {editableRow && canEditAll ? (
                                <button
                                  type="button"
                                  onClick={() => openCellEditor(officer, dayIso)}
                                  className="no-print opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-0.5 rounded-full border border-dashed border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569] hover:bg-[#EEEDF7] transition-opacity"
                                >
                                  <Plus className="h-2.5 w-2.5" strokeWidth={2} />
                                  Set
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-[#9CA3AF]">
                              <span>—</span>
                              {editableRow ? (
                                <button
                                  type="button"
                                  onClick={() => openCellEditor(officer, dayIso)}
                                  className={`no-print inline-flex items-center gap-0.5 rounded-full border border-dashed border-[#CFCDE0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B1361] hover:bg-[#EEEDF7] ${
                                    officer.isMe
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                                  } transition-opacity`}
                                >
                                  <Plus className="h-3 w-3" strokeWidth={2} />
                                  Set
                                </button>
                              ) : null}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Prepare Workplan Modal / Drawer (hidden behind the button until opened) */}
      {prepareOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18153A]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setPrepareOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="prepare-workplan-title"
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[#E4E6F0] px-6 py-4">
              <div>
                <h2
                  id="prepare-workplan-title"
                  className="font-serif text-lg font-bold text-[#1B1361]"
                >
                  Prepare Workplan
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPrepareOpen(false)}
                aria-label="Close Prepare Workplan"
                className="rounded-xl border border-[#E4E6F0] p-2 text-[#55536B] hover:bg-[#F6F7FB]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* 3 Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[#E4E6F0] bg-[#FAFBFD] px-6 py-2.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("edit");
                  setErrorMsg("");
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 transition-colors ${
                  activeTab === "edit"
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:bg-[#EEEDF7] hover:text-[#1B1361]"
                }`}
              >
                <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                Edit day assignment
              </button>

              {canBuild ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("builder");
                    setErrorMsg("");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 transition-colors ${
                    activeTab === "builder"
                      ? "bg-[#1B1361] text-white"
                      : "text-[#55536B] hover:bg-[#EEEDF7] hover:text-[#1B1361]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Monthly builder
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setActiveTab("upload");
                  setErrorMsg("");
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 transition-colors ${
                  activeTab === "upload"
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:bg-[#EEEDF7] hover:text-[#1B1361]"
                }`}
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                Upload workplan
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 text-xs">
              {errorMsg ? <UxErrorBanner title="Could not complete request." reason={errorMsg} /> : null}

              {activeTab === "edit" ? (
                <form onSubmit={saveDaySlot} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {canEditAll && officers.length > 0 ? (
                      <label className="space-y-1 font-semibold">
                        Officer
                        <select
                          value={editOfficerEmail}
                          onChange={(e) => setEditOfficerEmail(e.target.value)}
                          className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                        >
                          {officers.map((o) => (
                            <option key={o.email || o.name} value={o.email}>
                              {o.name}
                              {o.isMe ? " (You)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <div className="space-y-1">
                        <span className="font-semibold block">Officer</span>
                        <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2 font-semibold text-[#1B1361]">
                          {currentUser?.name || "You"}
                        </div>
                      </div>
                    )}

                    <label className="space-y-1 font-semibold">
                      Date {editDate ? `(${formatDateDMY(editDate)})` : ""}
                      <input
                        type="date"
                        required
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                      />
                    </label>

                    <label className="space-y-1 font-semibold">
                      Campus / Main Office
                      <select
                        value={editCampus}
                        onChange={(e) => {
                          const next = e.target.value;
                          setEditCampus(next);
                          setEditLocation(next);
                          if (next.trim().toLowerCase() === "main office") {
                            setEditSection("");
                            if (
                              editFocus !== "Office Work" &&
                              editFocus !== "Departmental Meetings"
                            ) {
                              setEditFocus("Office Work");
                            }
                          }
                        }}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                      >
                        <option value="Main Office">Main Office</option>
                        {campuses.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 font-semibold">
                      Section visited
                      <input
                        type="text"
                        list="workplan-section-suggestions"
                        disabled={isMainOffice}
                        placeholder={
                          isMainOffice
                            ? "Disabled (no sections at Main Office)"
                            : "e.g. Lower Primary / Secondary"
                        }
                        value={isMainOffice ? "" : editSection}
                        onChange={(e) => setEditSection(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal disabled:cursor-not-allowed disabled:bg-[#F3F4F8] disabled:text-[#6B7280]"
                      />
                      <datalist id="workplan-section-suggestions">
                        {selectedCampusSections.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </label>
                  </div>

                  {isMainOffice ? (
                    <div className="space-y-1.5">
                      <span className="block font-semibold">Focus / notes (Main Office)</span>
                      <div className="flex flex-wrap gap-2">
                        {(["Office Work", "Departmental Meetings"] as const).map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setEditFocus(option)}
                            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                              editFocus === option
                                ? "border-[#1B1361] bg-[#1B1361] text-white"
                                : "border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
                            }`}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <label className="block space-y-1 font-semibold">
                      Focus / notes
                      <textarea
                        rows={3}
                        placeholder="e.g. Observe 3 lessons; follow up on open action items; review lesson plans."
                        value={editFocus}
                        onChange={(e) => setEditFocus(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                      />
                    </label>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setPrepareOpen(false)}
                      className="rounded-xl border border-[#D4D6E4] px-4 py-2 font-semibold text-[#55536B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-[#1B1361] px-5 py-2 font-bold text-white disabled:opacity-50"
                    >
                      {busy ? "Saving..." : "Save day slot"}
                    </button>
                  </div>
                </form>
              ) : activeTab === "builder" && canBuild ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#1B1361]">Monthly Workplan Builder (HOD)</p>
                      <p className="text-[#55536B]">
                        Auto-rotates campuses Sat–Wed without repeating back-to-back locations and keeps Thursday for Main Office compilation.
                      </p>
                    </div>
                    <input
                      type="month"
                      value={buildMonth}
                      onChange={(e) => setBuildMonth(e.target.value)}
                      className="rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-semibold"
                    />
                  </div>

                  <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#1B1361]">
                        Special semester activities, no-observation weeks &amp; closures
                      </p>
                      <button
                        type="button"
                        onClick={fillFirstWeekPreset}
                        className="rounded-lg border border-[#C9A227] bg-[#FDF8E7] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] hover:bg-[#FAF0CD]"
                      >
                        Skip observations in Week 1
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#55536B]">Start date</span>
                        <input
                          type="date"
                          value={actStart}
                          onChange={(e) => setActStart(e.target.value)}
                          className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#55536B]">End date</span>
                        <input
                          type="date"
                          value={actEnd}
                          onChange={(e) => setActEnd(e.target.value)}
                          className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#55536B]">Activity type</span>
                        <select
                          value={actType}
                          onChange={(e) => setActType(e.target.value)}
                          className="w-full rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                        >
                          <option value="no_obs_campus">No observations · Campus checks</option>
                          <option value="no_obs_office">No observations · Main Office</option>
                          <option value="revision">Revision</option>
                          <option value="mid_exams">Mid-semester exams</option>
                          <option value="end_exams">End-of-semester exams</option>
                          <option value="closed">School closed</option>
                          <option value="office">Main Office days</option>
                        </select>
                      </label>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (actStart && actEnd && actLabel.trim()) {
                              setActivities((p) => [
                                ...p,
                                {
                                  startDate: actStart,
                                  endDate: actEnd,
                                  activityType: actType,
                                  label: actLabel.trim(),
                                },
                              ]);
                              setActLabel("");
                            }
                          }}
                          className="w-full rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 font-bold text-[#1B1361]"
                        >
                          + Activity
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Activity label (e.g. Week 1 Orientation or End-of-semester exams)"
                      value={actLabel}
                      onChange={(e) => setActLabel(e.target.value)}
                      className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5"
                    />
                    <p className="text-[11px] text-[#55536B]">
                      Tip: You can add mixed date ranges in the same week (for example, Sat–Mon at Campus checks and Tue–Wed at Main Office). Both No-observation options pause lesson observation targets automatically while keeping daily reporting open.
                    </p>
                    {activities.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activities.map((a, idx) => {
                          const typeBadge =
                            a.activityType === "no_obs_campus"
                              ? "Campus · No obs"
                              : a.activityType === "no_obs_office"
                                ? "Office · No obs"
                                : a.activityType === "closed"
                                  ? "Closed"
                                  : a.activityType === "office"
                                    ? "Office"
                                    : a.activityType;
                          return (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#D4D6E4] px-3 py-1"
                            >
                              <span className="rounded bg-[#EEEDF7] px-1.5 py-0.5 text-[10px] font-bold text-[#1B1361]">
                                {typeBadge}
                              </span>
                              <span>
                                {a.label} ({formatDateDMY(a.startDate)} – {formatDateDMY(a.endDate)})
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${a.label}`}
                                onClick={() =>
                                  setActivities((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-[#B42318] font-bold hover:opacity-75"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>

                  {clearMonthOpen ? (
                    <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-4 space-y-3">
                      <p className="font-bold text-[#B42318]">
                        Clear scheduled workplan for {buildMonth || month}?
                      </p>
                      <label className="flex items-start gap-2 text-xs text-[#18153A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={clearIncludeManual}
                          onChange={(e) => setClearIncludeManual(e.target.checked)}
                          className="mt-0.5 accent-[#B42318]"
                        />
                        <span>
                          Also clear manually edited schedule rows for this month (uploaded workplan documents are always preserved).
                        </span>
                      </label>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setClearMonthOpen(false)}
                          className="rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-1.5 font-semibold text-[#55536B]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void clearMonthPlan()}
                          className="rounded-xl bg-[#B42318] px-4 py-1.5 font-bold text-white disabled:opacity-50"
                        >
                          {busy ? "Clearing..." : "Confirm clear month"}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setClearMonthOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-3.5 py-2 font-bold text-[#B42318] hover:bg-[#FADBD8] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Clear month
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void downloadMonthlyWorkplan("pdf")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-bold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
                      >
                        <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Month PDF
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void downloadMonthlyWorkplan("csv")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-bold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Month CSV
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPrepareOpen(false)}
                        className="rounded-xl border border-[#D4D6E4] px-4 py-2 font-semibold text-[#55536B]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void generateMonthPlan()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#8BBD42] px-5 py-2 font-extrabold text-[#24400A] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {busy ? "Generating..." : "Generate Sat–Wed monthly schedule"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={uploadWorkplanFile} className="space-y-4">
                  <div>
                    <p className="font-bold text-[#1B1361]">Upload workplan</p>
                    <p className="text-[#55536B] mt-0.5">
                      Attach a prepared schedule in PDF, image (PNG / JPG / WEBP), or document (.docx) format. Files are validated by header bytes and stored privately for signed-in QA staff.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 font-semibold">
                      Target week date {uploadDate ? `(${formatDateDMY(uploadDate)})` : ""}
                      <input
                        type="date"
                        value={uploadDate}
                        onChange={(e) => setUploadDate(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
                      />
                    </label>
                    <label className="space-y-1 font-semibold">
                      Campus / Location
                      <select
                        value={uploadCampus}
                        onChange={(e) => setUploadCampus(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                      >
                        <option value="Main Office">Main Office</option>
                        {campuses.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 font-semibold">
                    Workplan file (PDF, image, or document — max 5 MB)
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,application/pdf,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="block w-full rounded-xl border border-[#D4D6E4] bg-[#F6F7FB] px-3 py-2 font-normal"
                    />
                  </label>

                  {uploadResult ? (
                    <div className="rounded-xl border border-[#CFE5AE] bg-[#F4F9ED] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#24400A]">
                          <FileImage className="h-4 w-4" strokeWidth={1.75} />
                          Uploaded: {uploadResult.fileName}
                        </span>
                        <PdfLink href={uploadResult.fileUrl} label="Open file" />
                      </div>
                      {uploadResult.fileKind === "image" ? (
                        <img
                          src={uploadResult.fileUrl}
                          alt={uploadResult.fileName}
                          className="max-h-56 rounded-lg border border-[#E4E6F0] object-contain bg-white"
                        />
                      ) : null}
                      {uploadResult.extractedText ? (
                        <pre className="max-h-36 overflow-auto rounded-lg border border-[#E4E6F0] bg-white p-2.5 text-[11px] whitespace-pre-wrap text-[#18153A]">
                          {uploadResult.extractedText}
                        </pre>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setPrepareOpen(false)}
                      className="rounded-xl border border-[#D4D6E4] px-4 py-2 font-semibold text-[#55536B]"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-5 py-2 font-bold text-white disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {busy ? "Uploading..." : "Upload workplan"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
