"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { AlertTriangle, RefreshCw, Users } from "lucide-react";
import { InfoTip, PdfLink, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface TrackerEscalations {
  openCount: number;
  overdueCount: number;
  escalatedCount: number;
  topOverdue: Array<{
    id: string;
    campus: string | null;
    owner: string | null;
    issue: string | null;
    daysOverdue: number;
    escalated: boolean;
  }>;
}

interface TrackerOfficer {
  name: string;
  email: string;
  role: string;
  section: string | null;
  noDaily: boolean;
  days: Record<string, Array<{ campus: string; pdfUrl: string | null }>>;
  weekly: { status: string; lessons?: number | null; avg?: number | null; pdfUrl?: string | null } | null;
  weeklyMissing: string | null;
  monthly: { status: string; pdfUrl?: string | null } | null;
  monthlyMissing: string | null;
}

export function TrackerWorkspace() {
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [month, setMonth] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [officers, setOfficers] = useState<TrackerOfficer[]>([]);
  const [escalations, setEscalations] = useState<TrackerEscalations | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async (ws?: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = ws ? `?weekStart=${encodeURIComponent(ws)}` : "";
      const res = await fetch(`/api/department/tracker${qs}`);
      const json = (await res.json()) as {
        weekStart?: string;
        weekEnd?: string;
        month?: string;
        days?: string[];
        escalations?: TrackerEscalations;
        officers?: TrackerOfficer[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load team tracker.");
      if (json.weekStart) setWeekStart(json.weekStart);
      if (json.weekEnd) setWeekEnd(json.weekEnd);
      if (json.month) setMonth(json.month);
      setDays(json.days || []);
      setEscalations(json.escalations || null);
      setOfficers(json.officers || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load team tracker.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">Team submission tracker</h1>
            <InfoTip text="Shows Sat–Wed daily visit submissions alongside Weekly (due Thu 1:30 PM EAT) and Monthly (due 1st at 2:00 PM EAT) compliance across all reporting staff and Data Analysts." />
          </div>
          <p className="text-sm text-[#55536B]">
            Week {formatDateDMY(weekStart)} to {formatDateDMY(weekEnd)} · Month {month}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Filter week start"
            value={weekStart}
            onChange={(e) => void load(e.target.value)}
            className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(weekStart)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? (
        <UxErrorBanner title="Could not load team tracker." reason={errorMsg} />
      ) : null}

      {escalations ? (
        <section className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#8A5300]" strokeWidth={1.75} />
              <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                Action Item Escalations &amp; Overdue Summary
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge label={`${escalations.openCount} Open`} tone="navy" />
              <StatusBadge
                label={`${escalations.overdueCount} Overdue (>14d)`}
                tone={escalations.overdueCount > 0 ? "red" : "green"}
              />
              <StatusBadge
                label={`${escalations.escalatedCount} Escalated to HOD`}
                tone={escalations.escalatedCount > 0 ? "amber" : "neutral"}
              />
              <Link
                href="/actions"
                className="ml-1 font-semibold text-[#1B1361] underline hover:opacity-80"
              >
                Manage action items
              </Link>
            </div>
          </div>
          {escalations.topOverdue.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {escalations.topOverdue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA]/60 px-3 py-2 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-[#B42318]">
                    <span className="truncate">{item.campus || "Campus"}</span>
                    <span className="tabular-nums shrink-0">{item.daysOverdue}d overdue</span>
                  </div>
                  <p className="text-[#18153A] truncate">{item.issue || "Action item"}</p>
                  <p className="text-[11px] text-[#55536B]">Owner: {item.owner || "Unassigned"}</p>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {loading ? (
        <SkeletonCard rows={5} />
      ) : officers.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E6F0] bg-white p-8 text-center text-xs text-[#55536B] space-y-2">
          <Users className="mx-auto h-6 w-6 text-[#1B1361]" strokeWidth={1.75} />
          <p className="font-semibold text-[#1B1361]">No reporting officers active in D1 yet.</p>
          <p>Invite QUASO staff and Data Analysts under People &amp; Access to track submissions here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Officer</th>
                {days.map((d) => (
                  <th key={d} className="p-3 text-center whitespace-nowrap tabular-nums">
                    {formatDateDMY(d).slice(0, 5)}
                  </th>
                ))}
                <th className="p-3 text-center">Weekly</th>
                <th className="p-3 text-center">Monthly</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {officers.map((o) => (
                <tr key={`${o.email || o.name}-${o.role}`} className="align-top hover:bg-[#F6F7FB]">
                  <td className="p-3">
                    <p className="font-semibold text-[#18153A]">{o.name}</p>
                    <p className="text-[11px] text-[#55536B]">
                      {o.role}
                      {o.section ? ` · ${o.section}` : ""}
                    </p>
                  </td>
                  {days.map((d) => {
                    const list = o.days[d] || [];
                    return (
                      <td key={d} className="p-3 text-center">
                        {o.noDaily ? (
                          <span className="text-[#9CA3AF]">—</span>
                        ) : list.length === 0 ? (
                          <span className="inline-block h-2 w-2 rounded-full bg-[#E4E6F0]" />
                        ) : (
                          <div className="space-y-1">
                            {list.map((entry, idx) => (
                              <div key={idx} className="rounded-lg bg-[#EEF6E2] px-2 py-1 text-[10px] font-semibold text-[#24400A]">
                                {entry.campus}
                                {entry.pdfUrl ? (
                                  <div className="mt-0.5">
                                    <PdfLink href={entry.pdfUrl} label="PDF" />
                                  </div>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="p-3 text-center space-y-1">
                    {o.weekly ? (
                      <>
                        <StatusBadge
                          label={o.weekly.status}
                          tone={o.weekly.status === "Late" ? "amber" : "green"}
                        />
                        {o.weekly.pdfUrl ? (
                          <div>
                            <PdfLink href={o.weekly.pdfUrl} label="PDF" />
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <StatusBadge
                        label={o.weeklyMissing || "Pending"}
                        tone={o.weeklyMissing === "Missing" ? "red" : "navy"}
                      />
                    )}
                  </td>
                  <td className="p-3 text-center space-y-1">
                    {o.monthly ? (
                      <>
                        <StatusBadge label={o.monthly.status} tone="green" />
                        {o.monthly.pdfUrl ? (
                          <div>
                            <PdfLink href={o.monthly.pdfUrl} label="PDF" />
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <StatusBadge
                        label={o.monthlyMissing || "Pending"}
                        tone={o.monthlyMissing === "Missing" ? "red" : "navy"}
                      />
                    )}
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
