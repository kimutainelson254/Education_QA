"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Printer,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { EmptyState, InfoTip, PdfLink, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface WorkplanRow {
  id: string;
  officerName: string | null;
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

export function WorkplansWorkspace() {
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [month, setMonth] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [canBuild, setCanBuild] = useState(false);
  const [campuses, setCampuses] = useState<Array<{ name: string; sections: string[] }>>([]);
  const [rows, setRows] = useState<WorkplanRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [editDate, setEditDate] = useState("");
  const [editLocation, setEditLocation] = useState("New Hargeisa");
  const [editCampus, setEditCampus] = useState("New Hargeisa Campus");
  const [editSection, setEditSection] = useState("");
  const [editFocus, setEditFocus] = useState("");

  const [buildMonth, setBuildMonth] = useState("");
  const [actStart, setActStart] = useState("");
  const [actEnd, setActEnd] = useState("");
  const [actType, setActType] = useState("revision");
  const [actLabel, setActLabel] = useState("");
  const [activities, setActivities] = useState<
    Array<{ startDate: string; endDate: string; activityType: string; label: string }>
  >([]);

  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [docxDate, setDocxDate] = useState("");
  const [docxPreview, setDocxPreview] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async (ws?: string) => {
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
        canBuild?: boolean;
        campuses?: Array<{ name: string; sections: string[] }>;
        activities?: Array<{ startDate: string; endDate: string; activityType: string; label: string }>;
        rows?: WorkplanRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load workplans.");
      if (json.weekStart) setWeekStart(json.weekStart);
      if (json.weekEnd) setWeekEnd(json.weekEnd);
      if (json.today && !editDate) setEditDate(json.today);
      if (json.today && !docxDate) setDocxDate(json.today);
      if (json.month) {
        setMonth(json.month);
        if (!buildMonth) setBuildMonth(json.month);
      }
      setDays(json.days || []);
      setCanBuild(Boolean(json.canBuild));
      setCampuses(json.campuses || []);
      setActivities(json.activities || []);
      setRows(json.rows || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load workplans.");
    } finally {
      setLoading(false);
    }
  }, [editDate, docxDate, buildMonth]);

  useEffect(() => {
    void load();
  }, [load]);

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
          location: editLocation,
          campus: editCampus,
          sectionVisited: editSection,
          focusNotes: editFocus,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save day slot.");
      setNotice(json.message || "Workplan updated.");
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed.");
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
      if (!res.ok) throw new Error(json.error || "Could not generate workplan.");
      setNotice(json.message || "Generated monthly workplan.");
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Workplan builder failed.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocxWorkplan(e: React.FormEvent) {
    e.preventDefault();
    if (!docxFile) {
      setErrorMsg("Choose a .docx workplan file before uploading.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const fd = new FormData();
      fd.append("file", docxFile);
      fd.append("workDate", docxDate || editDate || weekStart);
      fd.append("campus", editCampus || "Main Office");
      const res = await fetch("/api/workplans", { method: "POST", body: fd });
      const json = (await res.json()) as {
        extractedText?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not upload .docx workplan.");
      setDocxPreview(json.extractedText || "");
      setDocxFile(null);
      setNotice(json.message || "Uploaded Word workplan.");
      await load(weekStart);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Word workplan upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Workplans &amp; Schedule
            </h1>
            <InfoTip text="View Sat–Thu campus schedules across the department, update your day slot, or generate a non-repeating monthly schedule (HOD)." />
          </div>
          <p className="text-sm text-[#55536B]">
            Week {weekStart} to {weekEnd} ({days.length} days)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            value={weekStart}
            onChange={(e) => void load(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361]"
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

      {errorMsg ? <UxErrorBanner title="Workplan error." reason={errorMsg} /> : null}

      {/* Day Editor + HOD Monthly Builder */}
      <div className="no-print grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={saveDaySlot}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3 text-xs"
        >
          <h2 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-1.5">
            <Calendar className="h-4 w-4" strokeWidth={1.75} />
            Edit day assignment
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 font-semibold">
              Date
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
              />
            </label>
            <label className="space-y-1 font-semibold">
              Campus / Main Office
              <select
                value={editCampus}
                onChange={(e) => {
                  setEditCampus(e.target.value);
                  setEditLocation(e.target.value);
                }}
                className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-normal"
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
                placeholder="e.g. Lower Primary / Office"
                value={editSection}
                onChange={(e) => setEditSection(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
              />
            </label>
            <label className="space-y-1 font-semibold">
              Focus / notes
              <input
                type="text"
                placeholder="Observations, action follow-up..."
                value={editFocus}
                onChange={(e) => setEditFocus(e.target.value)}
                className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#1B1361] px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            Save day slot
          </button>
        </form>

        {canBuild ? (
          <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                Monthly workplan builder (HOD)
              </h2>
              <input
                type="month"
                value={buildMonth}
                onChange={(e) => setBuildMonth(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] px-2.5 py-1 font-semibold"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-4">
              <input
                type="date"
                value={actStart}
                onChange={(e) => setActStart(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] px-2 py-1.5"
              />
              <input
                type="date"
                value={actEnd}
                onChange={(e) => setActEnd(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] px-2 py-1.5"
              />
              <select
                value={actType}
                onChange={(e) => setActType(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-2 py-1.5"
              >
                <option value="revision">Revision</option>
                <option value="mid_exams">Mid-term exams</option>
                <option value="end_exams">End-of-term exams</option>
                <option value="closed">School closed</option>
                <option value="office">Main Office days</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (actStart && actEnd && actLabel.trim()) {
                    setActivities((p) => [
                      ...p,
                      { startDate: actStart, endDate: actEnd, activityType: actType, label: actLabel.trim() },
                    ]);
                    setActLabel("");
                  }
                }}
                className="rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1.5 font-bold text-[#1B1361]"
              >
                + Activity
              </button>
            </div>
            <input
              type="text"
              placeholder="Activity label (e.g. Term 1 Exams)"
              value={actLabel}
              onChange={(e) => setActLabel(e.target.value)}
              className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5"
            />
            {activities.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {activities.map((a, idx) => (
                  <span key={idx} className="rounded-full bg-[#F6F7FB] border border-[#E4E6F0] px-2.5 py-1">
                    {a.label} ({a.startDate}..{a.endDate})
                  </span>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => void generateMonthPlan()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8BBD42] px-4 py-2 font-extrabold text-[#24400A] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Generate Sat–Wed monthly schedule
            </button>
          </div>
        ) : null}
      </div>

      {/* Upload .docx Workplan */}
      <form
        onSubmit={uploadDocxWorkplan}
        className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-1.5">
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              Upload Word workplan (.docx)
            </h2>
            <p className="text-[#55536B]">
              Attach your formatted weekly .docx schedule; its text is extracted and linked privately in D1 storage.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 font-semibold">
            Target week date
            <input
              type="date"
              value={docxDate}
              onChange={(e) => setDocxDate(e.target.value)}
              className="block rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
            />
          </label>
          <label className="flex-1 min-w-[220px] space-y-1 font-semibold">
            Word file (.docx, max 5 MB)
            <input
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setDocxFile(e.target.files?.[0] || null)}
              className="block w-full rounded-xl border border-[#D4D6E4] bg-[#F6F7FB] px-3 py-1.5 font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            Upload .docx
          </button>
        </div>
        {docxPreview ? (
          <pre className="max-h-44 overflow-auto rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-3 text-[11px] whitespace-pre-wrap text-[#18153A]">
            {docxPreview}
          </pre>
        ) : null}
      </form>

      {/* Workplans Table */}
      {loading ? (
        <SkeletonCard rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No workplan entries for this week"
          description="Use Edit day assignment above or run the Monthly Workplan Builder (HOD)."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Date &amp; day</th>
                <th className="p-3 text-left">Officer</th>
                <th className="p-3 text-left">Campus &amp; section</th>
                <th className="p-3 text-left">Focus / notes</th>
                <th className="p-3 text-right">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#F6F7FB]">
                  <td className="p-3 whitespace-nowrap tabular-nums">
                    <strong>{r.workDate}</strong>{" "}
                    <span className="text-[#55536B]">{r.dayName}</span>
                  </td>
                  <td className="p-3 font-semibold text-[#18153A]">{r.officerName}</td>
                  <td className="p-3">
                    <StatusBadge
                      label={r.campus || r.location || "—"}
                      tone={(r.campus || "").includes("Office") ? "navy" : "green"}
                    />
                    {r.sectionVisited ? (
                      <span className="ml-1.5 text-[#55536B]">{r.sectionVisited}</span>
                    ) : null}
                  </td>
                  <td className="p-3 text-[#55536B] max-w-md">{r.focusNotes || "—"}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    {r.fileUrl ? <PdfLink href={r.fileUrl} label="Doc" /> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
