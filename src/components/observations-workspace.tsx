"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  ExternalLink,
  Eye,
  FileText,
  Info,
  Search,
  X,
} from "lucide-react";
import { APP_B_OBSERVATION_URL } from "@/lib/qa/rules";
import { EmptyState, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface ObservationRow {
  id: string;
  observedDate: string | null;
  teacherName: string | null;
  reportingUnit: string;
  section: string | null;
  observerName: string | null;
  observerTitle: string | null;
  observationType: string | null;
  rubric: string | null;
  subject: string | null;
  className: string | null;
  lessonTitle: string | null;
  scoreEarned: number | null;
  scorePossible: number | null;
  percentage: number | null;
  generalRemarks: string | null;
  rubricPdfUrl: string | null;
}

interface DetailRow {
  id: string;
  domain: string | null;
  indicator: string | null;
  score: number | null;
  status: string | null;
  remark: string | null;
}

export function ObservationsWorkspace() {
  const sp = useSearchParams();
  const initialTab = sp.get("tab") === "rubric" ? "rubric" : "explorer";
  const initialQ = sp.get("q") || "";
  const initialBand = sp.get("band") || "";

  const [activeTab, setActiveTab] = useState<"explorer" | "rubric">(initialTab);
  const [q, setQ] = useState(initialQ);
  const [campus, setCampus] = useState("");
  const [band, setBand] = useState(initialBand);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<ObservationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [campusOptions, setCampusOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [selectedObs, setSelectedObs] = useState<ObservationRow | null>(null);
  const [details, setDetails] = useState<DetailRow[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    setActiveTab(sp.get("tab") === "rubric" ? "rubric" : "explorer");
  }, [sp]);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (campus) qs.set("campus", campus);
      if (band) qs.set("band", band);
      qs.set("page", String(page));

      const res = await fetch(`/api/observations?${qs.toString()}`);
      const json = (await res.json()) as {
        rows?: ObservationRow[];
        total?: number;
        totalPages?: number;
        campusOptions?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load observations.");
      setRows(json.rows || []);
      setTotal(json.total ?? 0);
      setTotalPages(json.totalPages ?? 1);
      if (json.campusOptions) setCampusOptions(json.campusOptions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load observations.");
    } finally {
      setLoading(false);
    }
  }, [q, campus, band, page]);

  useEffect(() => {
    if (activeTab === "explorer") void load();
  }, [activeTab, load]);

  async function openDetail(obs: ObservationRow) {
    setSelectedObs(obs);
    setDetails([]);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/observations?detailId=${encodeURIComponent(obs.id)}`);
      if (res.ok) {
        const json = (await res.json()) as { details?: DetailRow[] };
        setDetails(json.details || []);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Dual-Tab Switcher (Explorer vs Live App B Observation Rubric) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            Lesson observations
          </h1>
          <p className="text-sm text-[#55536B]">
            Inspect classroom rubric breakdowns or launch the live Observation Rubric form (App B).
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("explorer")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
              activeTab === "explorer"
                ? "bg-[#1B1361] text-white"
                : "text-[#55536B] hover:bg-[#EEEDF7]"
            }`}
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
            Observation records ({total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rubric")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
              activeTab === "rubric"
                ? "bg-[#C9A227] text-[#1B1361]"
                : "text-[#55536B] hover:bg-[#FDF8E7]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            New observation (App B)
          </button>
        </div>
      </div>

      {activeTab === "rubric" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CFCDE0] bg-[#EEEDF7] p-4 text-xs text-[#1B1361]">
            <div className="flex items-start gap-2.5">
              <Info className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-bold">Parallel Run Mode — Live Observation App (App B)</p>
                <p className="text-[#45407A] mt-0.5">
                  Headteachers and QA officers continue submitting rubric scores here during the parallel run. Every saved observation automatically syncs into this dashboard within 15 minutes.
                </p>
              </div>
            </div>
            <a
              href={APP_B_OBSERVATION_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 shrink-0"
            >
              Open full screen <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
            </a>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
            <iframe
              title="ELM Lesson Observation Form (App B)"
              src={APP_B_OBSERVATION_URL}
              className="h-[76vh] w-full border-0"
              allow="clipboard-write"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter bar */}
          <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#55536B]"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search teacher, observer, subject, topic..."
                className="w-full rounded-xl border border-[#D4D6E4] pl-9 pr-3 py-2 text-xs text-[#18153A] focus:border-[#1B1361] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by campus unit"
              value={campus}
              onChange={(e) => {
                setCampus(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-medium text-[#18153A]"
            >
              <option value="">All campus units</option>
              {campusOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by score band"
              value={band}
              onChange={(e) => {
                setBand(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-medium text-[#18153A]"
            >
              <option value="">All score bands</option>
              <option value="green">Green (&ge;85%)</option>
              <option value="amber">Developing (50–84%)</option>
              <option value="red">Red Flag (&lt;50%)</option>
            </select>
          </div>

          {errorMsg ? (
            <UxErrorBanner
              title="Could not load lesson observations."
              reason={errorMsg}
              nextStep="Check your connection and click Refresh."
            />
          ) : null}

          {loading ? (
            <SkeletonCard rows={6} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No observations match your filters"
              description="Try clearing the search query or switch tabs to record a new lesson observation."
              actionLabel="Record new observation"
              actionHref="/observations?tab=rubric"
            />
          ) : (
            <div className="rounded-2xl border border-[#E4E6F0] bg-white shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#EEEDF7] text-[#1B1361]">
                    <tr>
                      <th className="p-3 text-left">Date</th>
                      <th className="p-3 text-left">Teacher</th>
                      <th className="p-3 text-left">Campus &amp; section</th>
                      <th className="p-3 text-left">Subject / class</th>
                      <th className="p-3 text-left">Observer</th>
                      <th className="p-3 text-right">Score</th>
                      <th className="p-3 text-right">Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6F0]">
                    {rows.map((r) => {
                      const pct = Number(r.percentage ?? 0);
                      return (
                        <tr key={r.id} className="hover:bg-[#F6F7FB]/80">
                          <td className="p-3 tabular-nums whitespace-nowrap text-[#55536B]">
                            {r.observedDate}
                          </td>
                          <td className="p-3 font-semibold text-[#18153A]">
                            {r.teacherName}
                          </td>
                          <td className="p-3">
                            <p className="font-medium text-[#18153A]">{r.reportingUnit}</p>
                            <p className="text-[11px] text-[#55536B]">{r.section || "—"}</p>
                          </td>
                          <td className="p-3">
                            <p className="text-[#18153A]">{r.subject || r.lessonTitle || "—"}</p>
                            <p className="text-[11px] text-[#55536B]">{r.className || ""}</p>
                          </td>
                          <td className="p-3">
                            <p className="text-[#18153A]">{r.observerName}</p>
                            <p className="text-[11px] text-[#55536B]">{r.observerTitle || ""}</p>
                          </td>
                          <td className="p-3 text-right">
                            <StatusBadge
                              label={`${pct}%`}
                              tone={pct >= 85 ? "green" : pct < 50 ? "red" : "amber"}
                            />
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openDetail(r)}
                                className="rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                              >
                                Breakdown
                              </button>
                              {r.rubricPdfUrl ? (
                                <a
                                  href={r.rubricPdfUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open Rubric PDF on Drive"
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#1B1361] px-2.5 py-1 font-semibold text-white hover:opacity-95"
                                >
                                  <FileText className="h-3 w-3" strokeWidth={1.75} />
                                  PDF
                                </a>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between border-t border-[#E4E6F0] px-4 py-3 text-xs text-[#55536B]">
                <span>
                  Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-[#D4D6E4] px-3 py-1 font-semibold text-[#1B1361] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-[#D4D6E4] px-3 py-1 font-semibold text-[#1B1361] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Observation Rubric Breakdown Slide-Over Modal */}
      {selectedObs ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Observation rubric breakdown"
          className="fixed inset-0 z-50 flex justify-end bg-[#110C40]/50"
          onClick={() => setSelectedObs(null)}
        >
          <div
            className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E6F0] pb-4">
              <div>
                <h2 className="font-serif text-xl font-bold text-[#1B1361]">
                  {selectedObs.teacherName}
                </h2>
                <p className="text-xs text-[#55536B] mt-1">
                  {selectedObs.observedDate} · {selectedObs.reportingUnit} ({selectedObs.section}) · Observed by{" "}
                  {selectedObs.observerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedObs(null)}
                aria-label="Close breakdown"
                className="rounded-xl border border-[#E4E6F0] p-2 text-[#55536B] hover:bg-[#F6F7FB]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Overall score</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] mt-0.5 tabular-nums">
                  {selectedObs.percentage ?? 0}%
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Points earned</p>
                <p className="font-serif text-xl font-bold text-[#1B1361] mt-0.5 tabular-nums">
                  {selectedObs.scoreEarned ?? 0} / {selectedObs.scorePossible ?? 0}
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F7FB] p-3">
                <p className="text-[#55536B]">Rubric</p>
                <p className="font-semibold text-[#18153A] mt-1">
                  {selectedObs.rubric || selectedObs.observationType || "Classroom"}
                </p>
              </div>
            </div>

            {selectedObs.generalRemarks ? (
              <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-4 text-xs space-y-1">
                <p className="font-bold text-[#1B1361]">Observer general remarks</p>
                <p className="text-[#18153A] leading-relaxed whitespace-pre-wrap">
                  {selectedObs.generalRemarks}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="font-serif text-sm font-bold text-[#1B1361]">
                Indicator scores ({details.length})
              </h3>
              {loadingDetail ? (
                <SkeletonCard rows={4} />
              ) : details.length === 0 ? (
                <p className="text-xs text-[#55536B]">
                  No granular domain rows recorded for this observation ID.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E4E6F0]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#EEEDF7] text-[#1B1361]">
                      <tr>
                        <th className="p-2.5 text-left">Domain &amp; indicator</th>
                        <th className="p-2.5 text-center">Score</th>
                        <th className="p-2.5 text-left">Status / remark</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E6F0]">
                      {details.map((d) => (
                        <tr key={d.id} className="align-top">
                          <td className="p-2.5">
                            <p className="font-semibold text-[#1B1361]">{d.domain}</p>
                            <p className="text-[#18153A]">{d.indicator}</p>
                          </td>
                          <td className="p-2.5 text-center font-bold tabular-nums">
                            {d.score ?? "—"}
                          </td>
                          <td className="p-2.5 text-[#55536B]">
                            <span className="font-semibold text-[#18153A]">{d.status}</span>
                            {d.remark ? ` — ${d.remark}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
