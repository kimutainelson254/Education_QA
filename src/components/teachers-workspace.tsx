"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  GitMerge,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  UserMinus,
  UserX,
  X,
} from "lucide-react";
import { EmptyState, InfoTip, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

import type { TeachingTrack } from "@/lib/qa/rules";
import type { TermFilterOption } from "@/lib/qa/terms";

interface TeacherRow {
  id: string;
  name: string;
  campus: string | null;
  section: string | null;
  track: TeachingTrack | null;
  trackLabel: string;
  trackSource: "Manual" | "Auto" | "Unassigned";
  observedSubjectsSummary: string;
  status: string | null;
  observationsCount: number;
  averagePct: number | null;
  latestDate: string | null;
  onWatchList: boolean;
}

export function TeachersWorkspace() {
  const [canEdit, setCanEdit] = useState(false);
  const [campuses, setCampuses] = useState<Array<{ name: string; sections: string[] }>>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [campusFilter, setCampusFilter] = useState("");
  const [termFilter, setTermFilter] = useState("current");
  const [termOptions, setTermOptions] = useState<TermFilterOption[]>([]);
  const [defaultTermId, setDefaultTermId] = useState("current");
  const [termLabel, setTermLabel] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Active" | "Left" | "Watch" | "All">("Active");

  // Add / Transfer / Merge controls
  const [newName, setNewName] = useState("");
  const [newCampus, setNewCampus] = useState("");
  const [newSection, setNewSection] = useState("");
  const [editing, setEditing] = useState<TeacherRow | null>(null);
  const [mergePrimary, setMergePrimary] = useState("");
  const [mergeDup, setMergeDup] = useState("");
  const [manageOpen, setManageOpen] = useState(false);
  const [manageQuery, setManageQuery] = useState("");
  const [manageConfirmTeacher, setManageConfirmTeacher] = useState<TeacherRow | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = termFilter ? `?term=${encodeURIComponent(termFilter)}` : "";
      const res = await fetch(`/api/people/teachers${qs}`);
      const json = (await res.json()) as {
        canEdit?: boolean;
        campuses?: Array<{ name: string; sections: string[] }>;
        sections?: string[];
        teachers?: TeacherRow[];
        term?: {
          selectedId: string;
          defaultTermId: string;
          label: string;
          options: TermFilterOption[];
        };
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load teacher roster.");
      setCanEdit(Boolean(json.canEdit));
      setCampuses(json.campuses || []);
      setSections(json.sections || []);
      setTeachers(json.teachers || []);
      if (json.term) {
        setTermOptions(json.term.options || []);
        setDefaultTermId(json.term.defaultTermId || "current");
        setTermLabel(json.term.label || "");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load teacher roster.");
    } finally {
      setLoading(false);
    }
  }, [termFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  async function mutate(payload: Record<string, unknown>) {
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/teachers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed.");
      setNotice(json.message || "Updated roster.");
      setEditing(null);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Roster update failed.");
    } finally {
      setBusy(false);
    }
  }

  const filtered = teachers.filter((t) => {
    if (statusFilter === "Active" && t.status !== "Active") return false;
    if (statusFilter === "Left" && t.status === "Active") return false;
    if (statusFilter === "Watch" && !t.onWatchList) return false;
    if (campusFilter && t.campus !== campusFilter) return false;
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      if (
        !t.name.toLowerCase().includes(needle) &&
        !(t.campus || "").toLowerCase().includes(needle)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Teachers &amp; Watch List
            </h1>
            <InfoTip text="Maintains active and past teachers across campuses, flags consecutive Watch List scores below 65%, and merges duplicate roster spellings cleanly." />
          </div>
          <p className="text-sm text-[#55536B]">
            {teachers.filter((t) => t.status === "Active").length} active teachers ·{" "}
            {teachers.filter((t) => t.onWatchList).length} on Watch List
            {termLabel ? ` (${termLabel})` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/exports?type=teachers"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export CSV
          </a>
          {canEdit ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void mutate({ action: "auto_assign_campuses" })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                Auto-assign missing campuses
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setManageConfirmTeacher(null);
                  setManageQuery("");
                  setManageOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                Manage teachers
              </button>
            </>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? <UxErrorBanner title="Could not update teacher roster." reason={errorMsg} /> : null}

      {/* Add & Merge tools (HOD only) */}
      {canEdit ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void mutate({ action: "add", name: newName, campus: newCampus, section: newSection });
              setNewName("");
            }}
            className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3"
          >
            <h2 className="font-serif text-sm font-bold text-[#1B1361] flex items-center gap-1.5">
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Add new teacher
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-4 text-xs">
              <input
                type="text"
                required
                placeholder="Full name *"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] px-3 py-2 sm:col-span-2"
              />
              <select
                required
                value={newCampus}
                onChange={(e) => setNewCampus(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
              >
                <option value="">Campus *</option>
                {campuses.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={newSection}
                onChange={(e) => setNewSection(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
              >
                <option value="">Section *</option>
                {sections.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Add to roster
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void mutate({ action: "merge", primaryId: mergePrimary, duplicateId: mergeDup });
            }}
            className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3"
          >
            <h2 className="font-serif text-sm font-bold text-[#1B1361] flex items-center gap-1.5">
              <GitMerge className="h-4 w-4" strokeWidth={1.75} />
              Merge duplicate teacher spellings
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <select
                required
                value={mergePrimary}
                onChange={(e) => setMergePrimary(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
              >
                <option value="">Keep primary teacher *</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.campus || "Unassigned"})
                  </option>
                ))}
              </select>
              <select
                required
                value={mergeDup}
                onChange={(e) => setMergeDup(e.target.value)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
              >
                <option value="">Remove duplicate *</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.campus || "Unassigned"})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-2 text-xs font-bold text-[#1B1361] disabled:opacity-50"
            >
              Merge observations into primary
            </button>
          </form>
        </div>
      ) : null}

      {/* Inline edit drawer */}
      {editing ? (
        <div className="rounded-2xl border-2 border-[#1B1361] bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-sm font-bold text-[#1B1361]">Edit {editing.name}</h3>
            <button type="button" onClick={() => setEditing(null)} className="text-[#55536B]">
              Close
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              type="text"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="rounded-xl border border-[#D4D6E4] px-3 py-2"
            />
            <select
              value={editing.campus || ""}
              onChange={(e) => setEditing({ ...editing, campus: e.target.value })}
              className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
            >
              {campuses.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={editing.section || ""}
              onChange={(e) => setEditing({ ...editing, section: e.target.value })}
              className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-2"
            >
              {sections.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void mutate({
                    action: "transfer",
                    id: editing.id,
                    campus: editing.campus || "Campus not set",
                    section: editing.section || "KG",
                  })
                }
                className="flex-1 rounded-xl bg-[#1B1361] px-3 py-2 font-semibold text-white"
              >
                Save transfer
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void mutate({ action: "rename", id: editing.id, name: editing.name })}
                className="rounded-xl border border-[#CFCDE0] px-3 py-2 font-semibold text-[#1B1361]"
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Filter bar */}
      <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#55536B]" strokeWidth={1.75} />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search teacher or campus..."
            className="w-full rounded-xl border border-[#D4D6E4] pl-9 pr-3 py-2"
          />
        </div>
        {termOptions.length > 0 ? (
          <select
            aria-label="Filter Watch List by academic term or year"
            value={termFilter === "current" ? defaultTermId : termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-semibold text-[#1B1361]"
          >
            {termOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}{opt.isCurrent ? " · Current" : ""}
              </option>
            ))}
          </select>
        ) : null}
        <select
          value={campusFilter}
          onChange={(e) => setCampusFilter(e.target.value)}
          className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-medium"
        >
          <option value="">All campuses</option>
          {Array.from(new Set(teachers.map((t) => t.campus).filter(Boolean))).map((c) => (
            <option key={c!} value={c!}>
              {c}
            </option>
          ))}
        </select>
        <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-1 font-semibold">
          {(["Active", "Watch", "Left", "All"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-1 ${
                statusFilter === s ? "bg-[#1B1361] text-white" : "text-[#55536B]"
              }`}
            >
              {s === "Watch" ? "Watch List" : s}
            </button>
          ))}
        </div>
        <Link
          href="/people/observers?tab=unobserved"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBDDA8] bg-[#FDF9EE] px-3 py-2 font-semibold text-[#8A5300] hover:bg-[#FAF0CD]"
        >
          <UserX className="h-3.5 w-3.5" strokeWidth={1.75} />
          Not observed
        </Link>
      </div>

      {loading ? (
        <SkeletonCard rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No teachers match this filter"
          description="Clear the search box or switch the roster filter above."
          icon={UserCheck}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Teacher</th>
                <th className="p-3 text-left">Campus &amp; section</th>
                <th className="p-3 text-left">Track</th>
                <th className="p-3 text-right">Obs</th>
                <th className="p-3 text-right">Avg %</th>
                <th className="p-3 text-center">Status</th>
                {canEdit ? <th className="p-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {filtered.slice(0, 120).map((t) => (
                <tr key={t.id} className="hover:bg-[#F6F7FB]">
                  <td className="p-3 font-semibold text-[#18153A]">
                    <span>{t.name}</span>
                    {t.onWatchList ? (
                      <span className="ml-2">
                        <StatusBadge label="Watch List" tone="amber" />
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3 text-[#55536B]">
                    {t.campus || "Campus not set"} · {t.section || "—"}
                  </td>
                  <td className="p-3">
                    {canEdit ? (
                      <select
                        aria-label={`Track for ${t.name}`}
                        disabled={busy}
                        value={t.track || ""}
                        onChange={(e) => {
                          const val = e.target.value as TeachingTrack | "";
                          if (!val) return;
                          void mutate({ action: "set_track", id: t.id, track: val });
                        }}
                        className="rounded-lg border border-[#D4D6E4] bg-white px-2 py-1 text-[11px] font-semibold text-[#1B1361]"
                      >
                        {!t.track ? <option value="">Unassigned</option> : null}
                        <option value="English">English Medium</option>
                        <option value="Arabic">Arabic</option>
                        <option value="Somali">Somali</option>
                      </select>
                    ) : (
                      <StatusBadge
                        label={t.trackLabel || "Unassigned"}
                        tone={
                          t.track === "English"
                            ? "navy"
                            : t.track === "Arabic"
                              ? "green"
                              : t.track === "Somali"
                                ? "amber"
                                : "neutral"
                        }
                      />
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums">{t.observationsCount}</td>
                  <td className="p-3 text-right tabular-nums">
                    {t.averagePct !== null ? `${t.averagePct}%` : "—"}
                  </td>
                  <td className="p-3 text-center">
                    <StatusBadge
                      label={t.status || "Active"}
                      tone={t.status === "Active" ? "green" : "neutral"}
                    />
                  </td>
                  {canEdit ? (
                    <td className="p-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing(t)}
                        className="rounded-lg border border-[#CFCDE0] px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        Edit
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Manage teachers modal (safe two-step Mark Left / Restore Active) */}
      {manageOpen && canEdit ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage teachers status"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#D4D6E4] bg-white p-5 shadow-xl space-y-4 text-xs max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Manage teachers (Mark Left / Restore)
                </h2>
                <p className="text-[#55536B]">
                  Destructive roster status actions live here so teachers cannot be marked Left by mistake from the main table.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManageOpen(false);
                  setManageConfirmTeacher(null);
                }}
                className="rounded-lg p-1 text-[#55536B] hover:bg-[#EEEDF7]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {manageConfirmTeacher ? (
              <div className="rounded-xl border-2 border-[#F1B7B1] bg-[#FDECEA] p-4 space-y-3">
                <p className="font-serif text-sm font-bold text-[#B42318]">
                  {manageConfirmTeacher.status === "Active"
                    ? `Confirm marking "${manageConfirmTeacher.name}" as Left?`
                    : `Restore "${manageConfirmTeacher.name}" to Active?`}
                </p>
                <p className="text-[#55536B]">
                  {manageConfirmTeacher.campus || "Campus not set"} · {manageConfirmTeacher.section || "—"} ·{" "}
                  {manageConfirmTeacher.observationsCount} past observation(s) will remain preserved.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const target = manageConfirmTeacher;
                      await mutate({
                        action: "set_status",
                        id: target.id,
                        status: target.status === "Active" ? "Left" : "Active",
                      });
                      setManageConfirmTeacher(null);
                    }}
                    className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
                      manageConfirmTeacher.status === "Active" ? "bg-[#B42318]" : "bg-[#24400A]"
                    }`}
                  >
                    {manageConfirmTeacher.status === "Active"
                      ? "Confirm Mark Left"
                      : "Confirm Restore Active"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setManageConfirmTeacher(null)}
                    className="rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-semibold text-[#18153A]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#55536B]" strokeWidth={1.75} />
              <input
                type="search"
                value={manageQuery}
                onChange={(e) => setManageQuery(e.target.value)}
                placeholder="Search teacher by name or campus..."
                className="w-full rounded-xl border border-[#D4D6E4] pl-8 pr-3 py-2"
              />
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-[#F0F1F7] rounded-xl border border-[#E4E6F0]">
              {teachers
                .filter((t) => {
                  const mq = manageQuery.trim().toLowerCase();
                  if (!mq) return true;
                  return (
                    t.name.toLowerCase().includes(mq) ||
                    (t.campus || "").toLowerCase().includes(mq) ||
                    (t.section || "").toLowerCase().includes(mq)
                  );
                })
                .map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18153A] truncate">{t.name}</p>
                      <p className="text-[11px] text-[#55536B]">
                        {t.campus || "Campus not set"} · {t.section || "—"} · {t.status || "Active"}
                      </p>
                    </div>
                    {t.status === "Active" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setManageConfirmTeacher(t)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F1B7B1] bg-[#FDECEA] px-2.5 py-1 font-semibold text-[#B42318] hover:bg-[#FAD6D2] disabled:opacity-50"
                      >
                        <UserMinus className="h-3 w-3" strokeWidth={1.75} />
                        Mark left
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setManageConfirmTeacher(t)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CFE5AE] bg-[#EEF6E2] px-2.5 py-1 font-semibold text-[#24400A] hover:bg-[#E1F0CC] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        Restore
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
