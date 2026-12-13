"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Save, Settings } from "lucide-react";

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
      holidays: string[];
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

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/settings");
      const json = (await res.json()) as SettingsPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not load settings.");
      setData(json);
      setCampusesJson(JSON.stringify(json.values.campuses, null, 2));
      setScopeJson(JSON.stringify(json.values.report_scope, null, 2));
      setCoveredJson(JSON.stringify(json.values.covered_by, null, 2));
      setRolePermsJson(JSON.stringify(json.values.role_perms, null, 2));
      setHolidaysText((json.values.academic_calendar.holidays || []).join(", "));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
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
            <p className="text-xs text-[#55536B]">
              Section head names and emails are kept strictly in D1 settings rather than application source code.
            </p>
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
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-base font-bold text-[#1B1361]">
            Academic calendar &amp; holidays
          </h3>
          {canEdit ? (
            <button
              type="button"
              disabled={busyKey === "academic_calendar"}
              onClick={() =>
                void saveSetting("academic_calendar", {
                  ...values.academic_calendar,
                  holidays: holidaysText
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save calendar
            </button>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["term1Start", "Semester 1 start"],
              ["term1End", "Semester 1 end"],
              ["term2Start", "Semester 2 start"],
              ["term2End", "Semester 2 end"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="space-y-1 text-xs font-semibold">
              {label}
              <input
                type="date"
                disabled={!canEdit}
                value={values.academic_calendar[field]}
                onChange={(e) =>
                  setData({
                    ...data,
                    values: {
                      ...values,
                      academic_calendar: {
                        ...values.academic_calendar,
                        [field]: e.target.value,
                      },
                    },
                  })
                }
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal disabled:bg-[#F5F5F9]"
              />
            </label>
          ))}
        </div>
        <div className="space-y-2">
          <label className="block space-y-1 text-xs font-semibold">
            School holidays (comma-separated YYYY-MM-DD)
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
              <span>Pick a holiday date:</span>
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
