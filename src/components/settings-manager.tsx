"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Eye, Plus, RefreshCw, Save, Settings, Trash2 } from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { CALENDAR_SCHOOL_SECTIONS, type AcademicYearConfig } from "@/lib/settings/defaults";
import { daysBetweenIso, formatCalendarSectionName, todayNairobiIso } from "@/lib/qa/rules";
import {
  buildAcademicTermCatalog,
  resolveAcademicYears,
  syncLegacyTermFields,
} from "@/lib/qa/terms";

interface SettingsPayload {
  values: {
    thresholds: {
      lessonsPerDay: number;
      greenScoreMin: number;
      redScoreMax: number;
      watchScoreMax: number;
      actionOverdueDays: number;
      defaultDailyTarget: number;
      aiDailyCap: number;
      inviteExpiryDays: number;
      sessionDays: number;
    };
    education_manager_email: string;
    new_hargeisa_units: Array<{
      name: string;
      sections: string[];
      title: string;
      headName: string;
      headEmail: string;
    }>;
    campuses: Array<{ name: string; sections: string[]; aliases?: string[] }>;
    categories: string[];
    sections: string[];
    role_perms: Record<string, string[]>;
    section_head_perms: string[];
    report_scope: Record<string, string[]>;
    covered_by: Record<string, string>;
    academic_calendar: {
      term1Start: string;
      term1End: string;
      term2Start: string;
      term2End: string;
      activeTermId?: string;
      academicYears?: AcademicYearConfig[];
      holidays: string[];
      holidayRanges?: Array<{
        label?: string;
        start: string;
        end: string;
        sections?: string[];
      }>;
    };
    reminders: {
      dailyMissingEnabled: boolean;
      dailyMissingHourEat: number;
      weeklyReminderEnabled: boolean;
      weeklyReminderHourEat: number;
      monthlyReminderEnabled: boolean;
      monthlyReminderHourEat: number;
      actionOverdueEnabled: boolean;
      workplanMissingEnabled: boolean;
      invitePendingEnabled: boolean;
      hodLateAlertEnabled: boolean;
      dailyEmailLimit: number;
    };
  };
  canEdit: boolean;
}

export function SettingsManager() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // JSON editors for structured collections
  const [campusesJson, setCampusesJson] = useState("");
  const [scopeJson, setScopeJson] = useState("");
  const [coveredJson, setCoveredJson] = useState("");
  const [rolePermsJson, setRolePermsJson] = useState("");
  const [holidaysText, setHolidaysText] = useState("");
  const [breakLabel, setBreakLabel] = useState("");
  const [breakStart, setBreakStart] = useState("");
  const [breakEnd, setBreakEnd] = useState("");
  const [breakSections, setBreakSections] = useState<string[]>([]);

  // Read-Only Account / Role Preview state (HOD)
  const [previewUsers, setPreviewUsers] = useState<
    Array<{ id: string; name: string; role: string; section: string | null; sectionHead: boolean }>
  >([]);
  const [selectedPreview, setSelectedPreview] = useState("off");
  const [busyPreview, setBusyPreview] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [res, previewRes] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/auth/role-preview").catch(() => null),
      ]);
      const json = (await res.json()) as SettingsPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not load settings.");
      setData(json);
      setCampusesJson(JSON.stringify(json.values.campuses, null, 2));
      setScopeJson(JSON.stringify(json.values.report_scope, null, 2));
      setCoveredJson(JSON.stringify(json.values.covered_by, null, 2));
      setRolePermsJson(JSON.stringify(json.values.role_perms, null, 2));
      setHolidaysText((json.values.academic_calendar.holidays || []).join(", "));
      const resolvedYears = resolveAcademicYears(json.values.academic_calendar);
      if (!json.values.academic_calendar.academicYears?.length && resolvedYears.length > 0) {
        setData({
          ...json,
          values: {
            ...json.values,
            academic_calendar: {
              ...json.values.academic_calendar,
              activeTermId: json.values.academic_calendar.activeTermId || "auto",
              academicYears: resolvedYears,
            },
          },
        });
      }

      if (previewRes && previewRes.ok) {
        const pJson = (await previewRes.json()) as {
          activePreviewKey?: string;
          users?: Array<{
            id: string;
            name: string;
            role: string;
            section: string | null;
            sectionHead: boolean;
          }>;
        };
        setPreviewUsers(pJson.users || []);
        setSelectedPreview(pJson.activePreviewKey || "off");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load settings.");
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

  async function saveSetting(key: string, value: unknown) {
    setBusyKey(key);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });
      const resJson = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(resJson.error || `Could not save ${key}.`);
      setNotice(`Saved setting "${key}" and recorded an audit entry.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Could not save ${key}.`);
    } finally {
      setBusyKey("");
    }
  }

  function parseJsonOrError(label: string, raw: string): unknown | null {
    try {
      return JSON.parse(raw);
    } catch {
      setErrorMsg(`${label} is not valid JSON. Check commas and quotes before saving.`);
      return null;
    }
  }

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-[#E2E1EC] bg-white p-8 text-sm text-[#55536B]">
        Loading workspace settings...
      </div>
    );
  }

  const { values, canEdit } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
            <Settings className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#1B1361]">
              Workspace settings
            </h2>
            <p className="text-sm text-[#55536B]">
              Database-backed thresholds, campuses, New Hargeisa unit heads, report scopes, and role permissions.
              {!canEdit ? " (Read-only view for Education Manager)" : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </button>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-4 py-3 text-sm font-medium text-[#B42318]"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Read-Only Account & Role Preview (HOD only) */}
      {canEdit ? (
        <section className="rounded-2xl border border-[#CFCDE0] bg-[#FAF9FD] p-6 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B1361] text-[#C9A227]">
                <Eye className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-serif text-base font-bold text-[#1B1361]">
                  Read-Only Account &amp; Role Preview
                </h3>
                <p className="text-xs text-[#55536B] mt-0.5">
                  Select any staff member or role template to open and browse their dashboard exactly as they see it. All saving, editing, and submitting remain locked in preview mode.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-1">
            <label className="flex-1 min-w-64 space-y-1 text-xs font-semibold text-[#18153A]">
              Account or role to view
              <select
                aria-label="Account or role to preview read-only"
                value={selectedPreview}
                onChange={(e) => setSelectedPreview(e.target.value)}
                className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-medium text-[#1B1361]"
              >
                <option value="off">HOD (Your own view)</option>
                {previewUsers.some(
                  (u) =>
                    u.role !== "Headteacher" &&
                    u.role !== "Principal" &&
                    u.role !== "Principal / Headteacher"
                ) ? (
                  <optgroup label="Team Member Accounts (Exact account view)">
                    {previewUsers
                      .filter(
                        (u) =>
                          u.role !== "Headteacher" &&
                          u.role !== "Principal" &&
                          u.role !== "Principal / Headteacher"
                      )
                      .map((u) => (
                        <option key={u.id} value={`user:${u.id}`}>
                          {u.name} — {u.role}
                          {u.sectionHead ? " · Section Head" : ""}
                          {u.section ? ` (${u.section})` : ""}
                        </option>
                      ))}
                  </optgroup>
                ) : null}
                <optgroup label="Principals & Headteachers Preview">
                  {previewUsers
                    .filter(
                      (u) =>
                        u.role === "Headteacher" ||
                        u.role === "Principal" ||
                        u.role === "Principal / Headteacher"
                    )
                    .map((u) => (
                      <option key={u.id} value={`user:${u.id}`}>
                        {u.name} — {u.role}
                      </option>
                    ))}
                  <option value="headteacher">Headteacher — Main KG</option>
                  <option value="principal">Principal — Masalaha Secondary</option>
                </optgroup>
                <optgroup label="QA & Management Role Templates">
                  <option value="quaso">QUASO Officer (Role template)</option>
                  <option value="quaso_head">QUASO · Section Head (Role template)</option>
                  <option value="data_analyst">Data Analyst (Role template)</option>
                  <option value="education_manager">Education Manager (Role template)</option>
                </optgroup>
              </select>
            </label>

            <button
              type="button"
              disabled={busyPreview}
              onClick={async () => {
                setBusyPreview(true);
                setErrorMsg("");
                try {
                  const res = await fetch("/api/auth/role-preview", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ mode: selectedPreview }),
                  });
                  const json = (await res.json()) as { error?: string };
                  if (!res.ok) throw new Error(json.error || "Could not switch preview mode.");
                  window.location.assign(selectedPreview === "off" ? "/settings" : "/");
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : "Preview switch failed.");
                } finally {
                  setBusyPreview(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              {busyPreview
                ? "Switching..."
                : selectedPreview === "off"
                  ? "Use HOD view"
                  : "Open Read-Only View"}
            </button>
          </div>

          <div className="pt-2 border-t border-[#E2E1EC] flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#55536B]">Quick tabs:</span>
            {[
              { id: "headteacher", label: "Headteacher" },
              { id: "principal", label: "Principal" },
              { id: "quaso", label: "QUASO Officer" },
              { id: "quaso_head", label: "Section Head" },
              { id: "data_analyst", label: "Data Analyst" },
              { id: "education_manager", label: "Education Manager" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busyPreview}
                onClick={async () => {
                  setBusyPreview(true);
                  setErrorMsg("");
                  try {
                    const res = await fetch("/api/auth/role-preview", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ mode: item.id }),
                    });
                    const json = (await res.json()) as { error?: string };
                    if (!res.ok) throw new Error(json.error || "Could not switch preview mode.");
                    window.location.assign("/");
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : "Preview switch failed.");
                  } finally {
                    setBusyPreview(false);
                  }
                }}
                className="rounded-full border border-[#D4D6E4] bg-[#F6F7FB] px-3 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Thresholds & Education Manager email */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-base font-bold text-[#1B1361]">
            Thresholds &amp; operational rules
          </h3>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "thresholds"}
              onClick={() => void saveSetting("thresholds", values.thresholds)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save thresholds
            </button>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {(
            [
              ["lessonsPerDay", "Lessons / day"],
              ["greenScoreMin", "Green score min (%)"],
              ["redScoreMax", "Red flag max (%)"],
              ["watchScoreMax", "Watch list max (%)"],
              ["actionOverdueDays", "Action overdue (days)"],
              ["defaultDailyTarget", "Default daily target"],
              ["aiDailyCap", "AI daily cap / user"],
              ["inviteExpiryDays", "Invite expiry (days)"],
              ["sessionDays", "Session lifetime (days)"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="space-y-1 text-xs font-semibold text-[#18153A]">
              {label}
              <input
                type="number"
                disabled={!canEdit}
                value={values.thresholds[field]}
                onChange={(e) =>
                  setData({
                    ...data,
                    values: {
                      ...values,
                      thresholds: {
                        ...values.thresholds,
                        [field]: Number(e.target.value || 0),
                      },
                    },
                  })
                }
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal tabular-nums disabled:bg-[#F5F5F9]"
              />
            </label>
          ))}
        </div>

        <div className="pt-2 border-t border-[#E2E1EC] flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-[260px] space-y-1 text-xs font-semibold text-[#18153A]">
            Education Manager report email
            <input
              type="email"
              disabled={!canEdit}
              placeholder="manager@elmischools.com"
              value={values.education_manager_email}
              onChange={(e) =>
                setData({
                  ...data,
                  values: { ...values, education_manager_email: e.target.value },
                })
              }
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal disabled:bg-[#F5F5F9]"
            />
          </label>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "education_manager_email"}
              onClick={() =>
                void saveSetting("education_manager_email", values.education_manager_email)
              }
              className="rounded-xl border border-[#CFCDE0] bg-white px-4 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
            >
              Save email
            </button>
          ) : null}
        </div>
      </section>

      {/* Automated Reminders & Daily Email Quota */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-[#1B1361]">
              Automated reminders &amp; EAT schedule
            </h3>
            <p className="text-xs text-[#55536B]">
              Turn individual reminders on or off, set East Africa Time (EAT) trigger hours, and protect daily Gmail limits.
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "reminders"}
              onClick={() => void saveSetting("reminders", values.reminders)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save reminders
            </button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {(
            [
              ["dailyMissingEnabled", "Daily report missing"],
              ["weeklyReminderEnabled", "Weekly report due / overdue"],
              ["monthlyReminderEnabled", "Monthly report due / overdue"],
              ["actionOverdueEnabled", "Action due soon & 14-day escalations"],
              ["workplanMissingEnabled", "Next week workplan missing"],
              ["invitePendingEnabled", "Unaccepted invitations (>2 days)"],
              ["hodLateAlertEnabled", "HOD late-submission digest"],
            ] as const
          ).map(([field, label]) => (
            <label
              key={field}
              className="flex items-center gap-2.5 rounded-xl border border-[#E2E1EC] p-3 font-semibold text-[#18153A]"
            >
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={values.reminders[field]}
                onChange={(e) =>
                  setData({
                    ...data,
                    values: {
                      ...values,
                      reminders: { ...values.reminders, [field]: e.target.checked },
                    },
                  })
                }
                className="h-4 w-4 accent-[#1B1361]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {(
            [
              ["dailyMissingHourEat", "Daily check hour (EAT 6–22)"],
              ["weeklyReminderHourEat", "Weekly check hour (EAT 6–22)"],
              ["monthlyReminderHourEat", "Monthly check hour (EAT 6–22)"],
              ["dailyEmailLimit", "Daily Gmail sending limit"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="space-y-1 font-semibold text-[#18153A]">
              {label}
              <input
                type="number"
                disabled={!canEdit}
                value={values.reminders[field]}
                onChange={(e) =>
                  setData({
                    ...data,
                    values: {
                      ...values,
                      reminders: { ...values.reminders, [field]: Number(e.target.value || 0) },
                    },
                  })
                }
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal tabular-nums disabled:bg-[#F5F5F9]"
              />
            </label>
          ))}
        </div>
      </section>

      {/* New Hargeisa Units & Heads */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-base font-bold text-[#1B1361]">
              New Hargeisa section units &amp; heads
            </h3>
          </div>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "new_hargeisa_units"}
              onClick={() => void saveSetting("new_hargeisa_units", values.new_hargeisa_units)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save units
            </button>
          ) : null}
        </div>
        <div className="space-y-3">
          {values.new_hargeisa_units.map((unit, idx) => (
            <div
              key={unit.name}
              className="grid gap-3 rounded-xl border border-[#E2E1EC] p-4 sm:grid-cols-3"
            >
              <div>
                <p className="text-xs font-bold text-[#1B1361]">{unit.name}</p>
                <p className="text-[11px] text-[#55536B]">
                  Sections: {unit.sections.join(", ")}
                </p>
              </div>
              <label className="space-y-1 text-xs font-semibold">
                Head name
                <input
                  type="text"
                  disabled={!canEdit}
                  value={unit.headName}
                  onChange={(e) => {
                    const next = [...values.new_hargeisa_units];
                    next[idx] = { ...unit, headName: e.target.value };
                    setData({ ...data, values: { ...values, new_hargeisa_units: next } });
                  }}
                  className="w-full rounded-xl border border-[#CFCDE0] px-3 py-1.5 text-sm font-normal disabled:bg-[#F5F5F9]"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                Head email
                <input
                  type="email"
                  disabled={!canEdit}
                  value={unit.headEmail}
                  onChange={(e) => {
                    const next = [...values.new_hargeisa_units];
                    next[idx] = { ...unit, headEmail: e.target.value };
                    setData({ ...data, values: { ...values, new_hargeisa_units: next } });
                  }}
                  className="w-full rounded-xl border border-[#CFCDE0] px-3 py-1.5 text-sm font-normal disabled:bg-[#F5F5F9]"
                />
              </label>
            </div>
          ))}
        </div>
      </section>

      {/* Academic calendar */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-2">
              <CalendarDays className="h-4 w-4" strokeWidth={1.75} />
              Academic calendar &amp; Holidays
            </h3>
            <p className="text-xs text-[#55536B] mt-0.5">
              Deadlines, reminders, and workplans pause automatically outside semester dates and during breaks.
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "academic_calendar"}
              onClick={() => {
                const yearsToSave =
                  values.academic_calendar.academicYears && values.academic_calendar.academicYears.length > 0
                    ? values.academic_calendar.academicYears
                    : resolveAcademicYears(values.academic_calendar);
                const synced = syncLegacyTermFields(
                  yearsToSave,
                  todayNairobiIso(),
                  values.academic_calendar
                );
                void saveSetting("academic_calendar", {
                  ...values.academic_calendar,
                  ...synced,
                  activeTermId: values.academic_calendar.activeTermId || "auto",
                  academicYears: yearsToSave,
                  holidays: holidaysText
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  holidayRanges: values.academic_calendar.holidayRanges || [],
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save calendar
            </button>
          ) : null}
        </div>
        {(() => {
          const cal = values.academic_calendar;
          const yearsList =
            cal.academicYears && cal.academicYears.length > 0
              ? cal.academicYears
              : resolveAcademicYears(cal);
          const termCatalog = buildAcademicTermCatalog(
            { ...cal, academicYears: yearsList },
            todayNairobiIso()
          );

          const updateYears = (nextYears: AcademicYearConfig[]) => {
            const synced = syncLegacyTermFields(nextYears, todayNairobiIso(), cal);
            setData({
              ...data,
              values: {
                ...values,
                academic_calendar: {
                  ...cal,
                  ...synced,
                  academicYears: nextYears,
                },
              },
            });
          };

          const addNextYear = () => {
            const latestLabel = yearsList[0]?.label || "2026/2027";
            const m = latestLabel.match(/(\d{4})\s*\/\s*(\d{4})/);
            const nextStartYear = m ? Number(m[1]) + 1 : new Date().getFullYear();
            const nextEndYear = nextStartYear + 1;
            const nextLabel = `${nextStartYear}/${nextEndYear}`;
            const nextId = `${nextStartYear}-${nextEndYear}`;
            updateYears([
              {
                id: nextId,
                label: nextLabel,
                semesters: [
                  {
                    id: `${nextId}:s1`,
                    name: "Semester 1",
                    start: `${nextStartYear}-08-01`,
                    end: `${nextStartYear}-12-15`,
                  },
                  {
                    id: `${nextId}:s2`,
                    name: "Semester 2",
                    start: `${nextEndYear}-01-03`,
                    end: `${nextEndYear}-06-15`,
                  },
                ],
              },
              ...yearsList,
            ]);
          };

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E1EC] bg-[#FAFBFD] px-4 py-3 text-xs">
                <div className="space-y-0.5">
                  <span className="font-bold text-[#1B1361]">Default active semester across dashboards</span>
                  <p className="text-[11px] text-[#55536B]">
                    Auto-detect picks the open semester by date (currently{" "}
                    <strong>
                      {termCatalog.activeSemester
                        ? `${termCatalog.activeSemester.semester.name} (${termCatalog.activeSemester.year.label})`
                        : "Not set"}
                    </strong>
                    ).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Active semester mode"
                    disabled={!canEdit}
                    value={cal.activeTermId || "auto"}
                    onChange={(e) =>
                      setData({
                        ...data,
                        values: {
                          ...values,
                          academic_calendar: {
                            ...cal,
                            activeTermId: e.target.value,
                          },
                        },
                      })
                    }
                    className="rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] disabled:bg-[#F5F5F9]"
                  >
                    <option value="auto">Auto-detect by date (Recommended)</option>
                    {termCatalog.options
                      .filter((o) => o.kind === "semester")
                      .map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          Pin: {opt.label}
                        </option>
                      ))}
                  </select>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={addNextYear}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#1B1361] bg-white px-3 py-1.5 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      Add academic year
                    </button>
                  ) : null}
                </div>
              </div>

              {yearsList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CFCDE0] p-4 text-xs text-[#55536B]">
                  No academic years configured yet. Click <strong>Add academic year</strong> above to set Semester 1 and Semester 2 dates.
                </div>
              ) : (
                <div className="space-y-3">
                  {yearsList.map((yr, yIdx) => (
                    <div
                      key={yr.id}
                      className="rounded-xl border border-[#E2E1EC] bg-white p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-bold text-[#1B1361] flex items-center gap-2">
                            <span>Academic Year</span>
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={yr.label}
                              onChange={(e) => {
                                const next = [...yearsList];
                                next[yIdx] = { ...yr, label: e.target.value };
                                updateYears(next);
                              }}
                              className="w-28 rounded-lg border border-[#CFCDE0] px-2.5 py-1 text-xs font-bold text-[#1B1361] disabled:bg-[#F5F5F9]"
                            />
                          </label>
                          {termCatalog.activeYear?.id === yr.id ? (
                            <span className="rounded-full bg-[#EEF6E2] border border-[#CFE5AE] px-2 py-0.5 text-[10px] font-bold text-[#24400A]">
                              Active year
                            </span>
                          ) : null}
                        </div>
                        {canEdit && yearsList.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => updateYears(yearsList.filter((_, i) => i !== yIdx))}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#F1B7B1] bg-[#FDECEA] px-2.5 py-1 text-[11px] font-semibold text-[#B42318]"
                          >
                            <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                            Remove year
                          </button>
                        ) : null}
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        {yr.semesters.map((sem, sIdx) => (
                          <div
                            key={sem.id}
                            className="rounded-xl border border-[#ECEBF4] bg-[#FAFBFD] p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                aria-label="Semester name"
                                disabled={!canEdit}
                                value={sem.name}
                                onChange={(e) => {
                                  const next = [...yearsList];
                                  const nextSems = [...yr.semesters];
                                  nextSems[sIdx] = { ...sem, name: e.target.value };
                                  next[yIdx] = { ...yr, semesters: nextSems };
                                  updateYears(next);
                                }}
                                className="w-36 rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1 text-xs font-bold text-[#1B1361] disabled:bg-[#F5F5F9]"
                              />
                              {termCatalog.activeSemester?.semester.id === sem.id ? (
                                <span className="rounded-full bg-[#1B1361] px-2 py-0.5 text-[10px] font-semibold text-white">
                                  Current
                                </span>
                              ) : null}
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <label className="space-y-1 font-semibold">
                                Start date
                                <input
                                  type="date"
                                  disabled={!canEdit}
                                  value={sem.start}
                                  onChange={(e) => {
                                    const next = [...yearsList];
                                    const nextSems = [...yr.semesters];
                                    nextSems[sIdx] = { ...sem, start: e.target.value };
                                    next[yIdx] = { ...yr, semesters: nextSems };
                                    updateYears(next);
                                  }}
                                  className="w-full rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1.5 text-xs font-normal disabled:bg-[#F5F5F9]"
                                />
                              </label>
                              <label className="space-y-1 font-semibold">
                                End date
                                <input
                                  type="date"
                                  disabled={!canEdit}
                                  value={sem.end}
                                  onChange={(e) => {
                                    const next = [...yearsList];
                                    const nextSems = [...yr.semesters];
                                    nextSems[sIdx] = { ...sem, end: e.target.value };
                                    next[yIdx] = { ...yr, semesters: nextSems };
                                    updateYears(next);
                                  }}
                                  className="w-full rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1.5 text-xs font-normal disabled:bg-[#F5F5F9]"
                                />
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Multi-day Holiday & Semester Break Ranges (e.g., 10-day Ramadhan break) */}
        <div className="rounded-xl border border-[#E2E1EC] bg-[#FAFBFD] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-[#1B1361]">
                Holidays &amp; Multi-Day Semester Breaks
              </h4>
              <p className="text-[11px] text-[#55536B]">
                Add extended breaks (e.g. Ramadhan or mid-semester holidays) — inclusive of From and To dates.
              </p>
            </div>
          </div>

          {(values.academic_calendar.holidayRanges || []).length > 0 ? (
            <div className="space-y-2">
              {(values.academic_calendar.holidayRanges || []).map((rng, idx) => {
                const days = rng.start && rng.end ? daysBetweenIso(rng.start, rng.end) + 1 : 0;
                const rngSections = (rng.sections || []).filter(Boolean);
                const scopeBadge =
                  rngSections.length === 0 ||
                  rngSections.length >= CALENDAR_SCHOOL_SECTIONS.length
                    ? "All sections"
                    : rngSections.map(formatCalendarSectionName).join(", ");
                return (
                  <div
                    key={`${rng.start}-${rng.end}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E1EC] bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#1B1361]">
                        {rng.label || "Holiday break"}
                      </span>
                      <span className="text-[#55536B] tabular-nums">
                        · {formatDateDMY(rng.start)} to {formatDateDMY(rng.end)}
                        {days > 0 ? ` (${days} day${days === 1 ? "" : "s"})` : ""}
                      </span>
                      <span className="rounded-full border border-[#D4D6E4] bg-[#F6F7FB] px-2 py-0.5 text-[10px] font-semibold text-[#1B1361]">
                        {scopeBadge}
                      </span>
                    </div>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          const next = (values.academic_calendar.holidayRanges || []).filter(
                            (_, i) => i !== idx
                          );
                          setData({
                            ...data,
                            values: {
                              ...values,
                              academic_calendar: {
                                ...values.academic_calendar,
                                holidayRanges: next,
                              },
                            },
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#F1B7B1] bg-[#FDECEA] px-2.5 py-1 text-[11px] font-semibold text-[#B42318]"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                        Remove
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[#55536B] italic">No multi-day holiday breaks configured yet.</p>
          )}

          {canEdit ? (
            <div className="space-y-3 pt-1">
              <div className="grid gap-3 sm:grid-cols-4 items-end">
                <label className="space-y-1 text-xs font-semibold">
                  Holiday / Break label
                  <input
                    type="text"
                    placeholder="e.g. Ramadhan Break"
                    value={breakLabel}
                    onChange={(e) => setBreakLabel(e.target.value)}
                    className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-normal"
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold">
                  From date
                  <input
                    type="date"
                    value={breakStart}
                    onChange={(e) => setBreakStart(e.target.value)}
                    className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-normal"
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold">
                  To date
                  <input
                    type="date"
                    value={breakEnd}
                    onChange={(e) => setBreakEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-normal"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!breakStart || !breakEnd) {
                      setErrorMsg("Choose both From and To dates for the holiday break.");
                      return;
                    }
                    if (breakEnd < breakStart) {
                      setErrorMsg("Holiday break To date must be on or after the From date.");
                      return;
                    }
                    setErrorMsg("");
                    const current = values.academic_calendar.holidayRanges || [];
                    const sectionsToSave =
                      breakSections.length >= CALENDAR_SCHOOL_SECTIONS.length
                        ? []
                        : breakSections;
                    setData({
                      ...data,
                      values: {
                        ...values,
                        academic_calendar: {
                          ...values.academic_calendar,
                          holidayRanges: [
                            ...current,
                            {
                              label: breakLabel.trim() || "School Break",
                              start: breakStart,
                              end: breakEnd,
                              sections: sectionsToSave,
                            },
                          ],
                        },
                      },
                    });
                    setBreakLabel("");
                    setBreakStart("");
                    setBreakEnd("");
                    setBreakSections([]);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1B1361] bg-white px-3 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  Add break
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#55536B]">Sections on holiday:</span>
                <button
                  type="button"
                  onClick={() => setBreakSections([])}
                  className={`rounded-full px-3 py-1 font-semibold border transition-colors ${
                    breakSections.length === 0
                      ? "bg-[#1B1361] text-white border-[#1B1361]"
                      : "bg-white text-[#55536B] border-[#D4D6E4] hover:bg-[#EEEDF7]"
                  }`}
                >
                  All sections
                </button>
                {CALENDAR_SCHOOL_SECTIONS.map((sec) => {
                  const checked = breakSections.includes(sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setBreakSections((prev) => {
                          const exists = prev.includes(sec);
                          const next = exists
                            ? prev.filter((s) => s !== sec)
                            : [...prev, sec];
                          return next.length >= CALENDAR_SCHOOL_SECTIONS.length ? [] : next;
                        });
                      }}
                      className={`rounded-full px-3 py-1 font-semibold border transition-colors ${
                        checked
                          ? "bg-[#C9A227] text-[#1B1361] border-[#C9A227]"
                          : "bg-white text-[#55536B] border-[#D4D6E4] hover:bg-[#FDF8E7]"
                      }`}
                    >
                      {formatCalendarSectionName(sec)}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <label className="block space-y-1 text-xs font-semibold">
            Single holiday dates (comma-separated YYYY-MM-DD)
            <input
              type="text"
              disabled={!canEdit}
              placeholder="2026-12-25, 2027-01-01"
              value={holidaysText}
              onChange={(e) => setHolidaysText(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal disabled:bg-[#F5F5F9]"
            />
          </label>
          {canEdit ? (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#55536B]">
              <span>Pick a single holiday date:</span>
              <input
                type="date"
                aria-label="Pick school holiday date"
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  const existing = holidaysText
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (!existing.includes(v)) {
                    setHolidaysText([...existing, v].join(", "));
                  }
                  e.target.value = "";
                }}
                className="rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361]"
              />
            </label>
          ) : null}
        </div>
      </section>

      {/* Structured JSON settings for Campuses, Report Scope, Covered-By, Role Permissions */}
      <div className="grid gap-6 lg:grid-cols-2">
        {[
          {
            key: "campuses",
            title: "Campuses, sections & aliases (JSON)",
            raw: campusesJson,
            setRaw: setCampusesJson,
          },
          {
            key: "role_perms",
            title: "Role permissions matrix (JSON)",
            raw: rolePermsJson,
            setRaw: setRolePermsJson,
          },
          {
            key: "report_scope",
            title: "Officer report scope mapping (JSON)",
            raw: scopeJson,
            setRaw: setScopeJson,
          },
          {
            key: "covered_by",
            title: "Covered-by officers (prevent double counting, JSON)",
            raw: coveredJson,
            setRaw: setCoveredJson,
          },
        ].map((block) => (
          <section
            key={block.key}
            className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-sm font-bold text-[#1B1361]">{block.title}</h3>
              {canEdit ? (
                <button
                  type="button"
                  disabled={busyKey === block.key}
                  onClick={() => {
                    const parsed = parseJsonOrError(block.title, block.raw);
                    if (parsed !== null) void saveSetting(block.key, parsed);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#CFCDE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                >
                  <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Save
                </button>
              ) : null}
            </div>
            <textarea
              rows={8}
              disabled={!canEdit}
              value={block.raw}
              onChange={(e) => block.setRaw(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] p-3 font-mono text-xs disabled:bg-[#F5F5F9]"
            />
          </section>
        ))}
      </div>
    </div>
  );
}
