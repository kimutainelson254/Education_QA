"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  Download,
  Eye,
  FileArchive,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { EmptyState, PdfLink, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";
import { TargetProgressBanner, type TargetProgressProps } from "./ui/target-progress-banner";
import { TeacherReviewPrompt } from "./teacher-review-prompt";
import type { TermFilterOption } from "@/lib/qa/terms";

const ObservationRubricForm = dynamic(
  () => import("./observation-rubric-form").then((m) => m.ObservationRubricForm),
  { loading: () => <SkeletonCard rows={6} /> }
);

interface ObservationRow {
  id: string;
  observedDate: string | null;
  timeIn?: string | null;
  timeOut?: string | null;
  teacherName: string | null;
  campus?: string | null;
  reportingUnit: string;
  section: string | null;
  observerName: string | null;
  observerTitle: string | null;
  observationType: string | null;
  rubric: string | null;
  subject: string | null;
  className: string | null;
  lessonTitle: string | null;
  learnersCount?: number | null;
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

export function ObservationsWorkspace({
  canCreate = true,
  canDelete = false,
  isHod = false,
  defaultToForm = false,
  isCampusLeader = false,
}: {
  canCreate?: boolean;
  canDelete?: boolean;
  isHod?: boolean;
  defaultToForm?: boolean;
  isCampusLeader?: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const qTab = sp.get("tab");
  const initialTab: "explorer" | "rubric" = !canCreate
    ? "explorer"
    : qTab === "rubric" || (!qTab && defaultToForm)
      ? "rubric"
      : "explorer";
  const initialQ = sp.get("q") || "";
  const initialCampus = sp.get("campus") || "";
  const initialBand = sp.get("band") || "";
  const initialFrom = sp.get("from") || "";
  const initialTo = sp.get("to") || "";
  const initialTerm =
    sp.get("term") ||
    (initialFrom || initialTo || initialQ ? "all" : "current");
  const initialObserver = sp.get("observer") || "";
  const initialPage = Math.max(1, Number(sp.get("page") || 1) || 1);

  const [tabOverride, setTabOverride] = useState<"explorer" | "rubric" | null>(null);
  const activeTab: "explorer" | "rubric" = !canCreate ? "explorer" : (tabOverride ?? initialTab);
  const [q, setQ] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [campus, setCampus] = useState(initialCampus);
  const [band, setBand] = useState(initialBand);
  const [termFilter, setTermFilter] = useState(initialTerm);
  const [termOptions, setTermOptions] = useState<TermFilterOption[]>([]);
  const [defaultTermId, setDefaultTermId] = useState("current");
  const [resolvedRange, setResolvedRange] = useState<{ from: string; to: string }>({
    from: initialFrom,
    to: initialTo,
  });
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo);
  const [observerFilter, setObserverFilter] = useState(initialObserver);
  const [page, setPage] = useState(initialPage);

  const [rows, setRows] = useState<ObservationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [campusOptions, setCampusOptions] = useState<string[]>([]);
  const [observerOptions, setObserverOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [selectedObs, setSelectedObs] = useState<ObservationRow | null>(null);
  const [details, setDetails] = useState<DetailRow[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingObs, setDeletingObs] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipStatusMsg, setZipStatusMsg] = useState("");
  const [sampleZipDownloading, setSampleZipDownloading] = useState(false);
  const [sampleZipStatus, setSampleZipStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [targetSummary, setTargetSummary] = useState<TargetProgressProps | null>(null);

  const listCacheRef = useRef<
    Map<
      string,
      {
        rows: ObservationRow[];
        total: number;
        totalPages: number;
        campusOptions: string[];
        observerOptions: string[];
        targetSummary?: TargetProgressProps;
      }
    >
  >(new Map());
  const detailCacheRef = useRef<
    Map<string, { observation?: Partial<ObservationRow>; details: DetailRow[] }>
  >(new Map());

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 220);
    return () => window.clearTimeout(t);
  }, [q]);

  const isFullscreenRubric = activeTab === "rubric" && canCreate;

  useEffect(() => {
    if (!isFullscreenRubric) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreenRubric]);

  const hasActiveFilters = Boolean(
    q.trim() ||
      campus ||
      band ||
      fromDate ||
      toDate ||
      observerFilter ||
      (termFilter !== "current" && termFilter !== defaultTermId)
  );

  const filterParamsString = useMemo(() => {
    const qs = new URLSearchParams();
    if (debouncedQ.trim()) qs.set("q", debouncedQ.trim());
    if (campus) qs.set("campus", campus);
    if (band) qs.set("band", band);
    if (termFilter === "custom" || fromDate || toDate) {
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
    } else if (termFilter) {
      qs.set("term", termFilter);
    }
    if (observerFilter) qs.set("observer", observerFilter);
    return qs.toString();
  }, [debouncedQ, campus, band, termFilter, fromDate, toDate, observerFilter]);

  const exportCsvHref = useMemo(() => {
    const qs = new URLSearchParams(filterParamsString);
    qs.delete("term");
    if (termFilter !== "custom" && !fromDate && !toDate) {
      if (resolvedRange.from) qs.set("from", resolvedRange.from);
      if (resolvedRange.to) qs.set("to", resolvedRange.to);
    }
    qs.set("type", "observations");
    return `/api/exports?${qs.toString()}`;
  }, [filterParamsString, termFilter, fromDate, toDate, resolvedRange]);

  // Sync tab, active filters, and page into the URL so reload / Back preserves context
  useEffect(() => {
    const qs = new URLSearchParams(filterParamsString);
    if (canCreate) qs.set("tab", activeTab);
    if (page > 1 && activeTab === "explorer") qs.set("page", String(page));
    const nextUrl = qs.toString() ? `/observations?${qs.toString()}` : "/observations";
    window.history.replaceState(null, "", nextUrl);
  }, [activeTab, canCreate, filterParamsString, page]);

  const load = useCallback(async (forceRefresh = false) => {
    const qs = new URLSearchParams(filterParamsString);
    qs.set("page", String(page));
    const cacheKey = qs.toString();

    if (!forceRefresh) {
      const hit = listCacheRef.current.get(cacheKey);
      if (hit) {
        setRows(hit.rows);
        setTotal(hit.total);
        setTotalPages(hit.totalPages);
        if (hit.campusOptions.length) setCampusOptions(hit.campusOptions);
        if (hit.observerOptions.length) setObserverOptions(hit.observerOptions);
        if (hit.targetSummary) setTargetSummary(hit.targetSummary);
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/observations?${cacheKey}`);
      const json = (await res.json()) as {
        rows?: ObservationRow[];
        total?: number;
        totalPages?: number;
        campusOptions?: string[];
        observerOptions?: string[];
        term?: {
          selectedId: string;
          defaultTermId: string;
          from: string;
          to: string;
          options: TermFilterOption[];
        };
        targetSummary?: TargetProgressProps;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load observations.");
      const nextRows = json.rows || [];
      const nextTotal = json.total ?? 0;
      const nextPages = json.totalPages ?? 1;
      setRows(nextRows);
      setTotal(nextTotal);
      setTotalPages(nextPages);
      if (json.campusOptions) setCampusOptions(json.campusOptions);
      if (json.observerOptions) setObserverOptions(json.observerOptions);
      if (json.term) {
        setTermOptions(json.term.options || []);
        setDefaultTermId(json.term.defaultTermId || "current");
        setResolvedRange({ from: json.term.from || "", to: json.term.to || "" });
      }
      if (json.targetSummary) setTargetSummary(json.targetSummary);
      listCacheRef.current.set(cacheKey, {
        rows: nextRows,
        total: nextTotal,
        totalPages: nextPages,
        campusOptions: json.campusOptions || [],
        observerOptions: json.observerOptions || [],
        targetSummary: json.targetSummary,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load observations.");
    } finally {
      setLoading(false);
    }
  }, [filterParamsString, page]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  // Close Breakdown slide-over on Escape
  useEffect(() => {
    if (!selectedObs) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedObs(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedObs]);

  function clearFilters() {
    setQ("");
    setDebouncedQ("");
    setCampus("");
    setBand("");
    setTermFilter(defaultTermId || "current");
    setFromDate("");
    setToDate("");
    setObserverFilter("");
    setPage(1);
  }

  async function openDetail(obs: ObservationRow) {
    setSelectedObs(obs);
    setConfirmDeleteOpen(false);
    setDeleteError("");
    setZipStatusMsg("");
    const cached = detailCacheRef.current.get(obs.id);
    if (cached) {
      if (cached.observation) {
        setSelectedObs((prev) => (prev ? { ...prev, ...cached.observation } : prev));
      }
      setDetails(cached.details);
      setLoadingDetail(false);
      return;
    }

    setDetails([]);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/observations?detailId=${encodeURIComponent(obs.id)}`);
      if (res.ok) {
        const json = (await res.json()) as {
          observation?: Partial<ObservationRow>;
          details?: DetailRow[];
        };
        const dets = json.details || [];
        detailCacheRef.current.set(obs.id, { observation: json.observation, details: dets });
        if (json.observation) {
          setSelectedObs((prev) => (prev ? { ...prev, ...json.observation } : prev));
        }
        setDetails(dets);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleDownloadBreakdownZip() {
    if (!selectedObs || zipDownloading || details.length === 0) return;
    setZipDownloading(true);
    setZipStatusMsg("");
    try {
      const {
        buildAppBPdfInputFromRecord,
        createZipOfObservationPdfs,
        renderAppBPdfBlob,
        requestObservationVerification,
        shortObsFileName,
        triggerBlobDownload,
      } = await import("@/lib/qa/app-b-pdf");
      const pdfInput = buildAppBPdfInputFromRecord(selectedObs, details);
      const verReq = {
        date: pdfInput.date,
        campus: pdfInput.campus,
        section: pdfInput.section,
        teacher: pdfInput.teacher,
        subject: pdfInput.subject,
        className: pdfInput.className,
        lessonTitle: pdfInput.lessonTitle,
        observer: pdfInput.observer,
        observerTitle: pdfInput.observerTitle,
        earned: pdfInput.earned,
        possible: pdfInput.possible,
        percentage: pdfInput.percentage,
      };
      const [verT, verQ] = await Promise.all([
        requestObservationVerification(verReq, "Teacher"),
        requestObservationVerification(verReq, "QA"),
      ]);
      const sn = shortObsFileName(pdfInput);
      const [blobT, blobQ] = await Promise.all([
        renderAppBPdfBlob(pdfInput, "teacher", verT.footerText),
        renderAppBPdfBlob(pdfInput, "internal", verQ.footerText),
      ]);
      const zipBlob = await createZipOfObservationPdfs([
        { name: `Teacher Copy - ${sn}.pdf`, blob: blobT },
        { name: `QA Copy - ${sn}.pdf`, blob: blobQ },
      ]);
      triggerBlobDownload(zipBlob, `Observation ${sn}.zip`);
      setZipStatusMsg(
        verT.offline || verQ.offline
          ? "Downloaded ZIP (marked OFFLINE verification)."
          : "Downloaded Teacher Copy & QA Copy ZIP."
      );
    } catch (err) {
      setZipStatusMsg(
        err instanceof Error ? err.message : "Could not generate observation PDFs."
      );
    } finally {
      setZipDownloading(false);
    }
  }

  async function handleDeleteObservation() {
    if (!selectedObs || !canDelete || deletingObs) return;
    setDeletingObs(true);
    setDeleteError("");
    try {
      const res = await fetch(
        `/api/observations?id=${encodeURIComponent(selectedObs.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not delete observation.");
      setSelectedObs(null);
      setConfirmDeleteOpen(false);
      listCacheRef.current.clear();
      detailCacheRef.current.delete(selectedObs.id);
      await load(true);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete observation.");
    } finally {
      setDeletingObs(false);
    }
  }

  async function handleDownloadSampleRubricsZip() {
    if (!isHod || sampleZipDownloading) return;
    setSampleZipDownloading(true);
    setSampleZipStatus(null);
    try {
      const { createSampleRubricsZipBlob, triggerBlobDownload } = await import("@/lib/qa/app-b-pdf");
      const zipBlob = await createSampleRubricsZipBlob();
      triggerBlobDownload(zipBlob, "ELM_QA_Sample_Rubrics_All_Sections.zip");
      setSampleZipStatus({
        ok: true,
        text: "Downloaded ELM_QA_Sample_Rubrics_All_Sections.zip (4 Landscape A4 PDFs: KG, Lower Primary, Upper Primary, Secondary).",
      });
    } catch (err) {
      setSampleZipStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Could not generate sample QA rubrics ZIP.",
      });
    } finally {
      setSampleZipDownloading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Dual-Tab Switcher (New observation vs Observation records) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            Lesson observations
          </h1>
          <p className="text-sm text-[#55536B]">
            Launch the classroom rubric to record a lesson observation or inspect saved records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isHod ? (
            <button
              type="button"
              onClick={() => void handleDownloadSampleRubricsZip()}
              disabled={sampleZipDownloading}
              title="Download Landscape A4 QA reference rubrics for KG, Lower Primary, Upper Primary, and Secondary as a ZIP"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9A227] bg-[#FDF8E7] px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#F9EECC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] disabled:opacity-50 cursor-pointer"
            >
              <FileArchive className="h-3.5 w-3.5 text-[#7A5D00]" strokeWidth={1.75} aria-hidden="true" />
              {sampleZipDownloading ? "Building Rubrics ZIP…" : "Sample QA Rubrics (ZIP)"}
            </button>
          ) : null}

          <div className="inline-flex rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm text-xs font-semibold">
            {canCreate ? (
              <button
                type="button"
                onClick={() => setTabOverride("rubric")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
                  activeTab === "rubric"
                    ? "bg-[#C9A227] text-[#1B1361]"
                    : "text-[#55536B] hover:bg-[#FDF8E7]"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                New observation
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setTabOverride("explorer")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
                activeTab === "explorer"
                  ? "bg-[#1B1361] text-white"
                  : "text-[#55536B] hover:bg-[#EEEDF7]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              Observation records ({total})
            </button>
          </div>
        </div>
      </div>

      {sampleZipStatus ? (
        <div
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            sampleZipStatus.ok
              ? "border-[#B7E4C7] bg-[#EAF7EF] text-[#145A32]"
              : "border-[#F1B7B1] bg-[#FDECEA] text-[#B42318]"
          }`}
        >
          <span>{sampleZipStatus.text}</span>
          <button
            type="button"
            onClick={() => setSampleZipStatus(null)}
            aria-label="Dismiss sample rubrics notice"
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {isCampusLeader ? <TeacherReviewPrompt enabled /> : null}

      {canCreate && targetSummary ? <TargetProgressBanner {...targetSummary} compact /> : null}

      {isFullscreenRubric ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[#F4F5FA]"
          role="region"
          aria-label="Lesson Observation Rubric"
        >
          <ObservationRubricForm
            fullscreen
            onRequestExit={() => {
              if (qTab === "rubric" && tabOverride === null && !defaultToForm) {
                router.push("/");
              } else {
                setTabOverride("explorer");
              }
            }}
            onExitToOverview={() => router.push("/")}
            onSaved={() => {
              listCacheRef.current.clear();
              void load(true);
            }}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter bar */}
          <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#55536B]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  aria-label="Search observations"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search teacher, observer, subject, topic…"
                  className="w-full rounded-xl border border-[#D4D6E4] pl-9 pr-3 py-2 text-xs text-[#18153A] focus:border-[#1B1361]"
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

              {observerOptions.length > 1 ? (
                <select
                  aria-label="Filter by observer"
                  value={observerFilter}
                  onChange={(e) => {
                    setObserverFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-medium text-[#18153A]"
                >
                  <option value="">All observers</option>
                  {observerOptions.map((obs) => (
                    <option key={obs} value={obs}>
                      {obs}
                    </option>
                  ))}
                </select>
              ) : null}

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

              <a
                href={exportCsvHref}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                Export CSV
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#F0F1F7] text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                {termOptions.length > 0 ? (
                  <label className="inline-flex items-center gap-1.5 text-[#55536B] font-medium">
                    <span>Term</span>
                    <select
                      aria-label="Filter by academic term or year"
                      value={
                        termFilter === "custom" || fromDate || toDate
                          ? "custom"
                          : termFilter === "current"
                            ? defaultTermId
                            : termFilter
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "custom") {
                          setTermFilter("custom");
                        } else {
                          setTermFilter(val);
                          setFromDate("");
                          setToDate("");
                        }
                        setPage(1);
                      }}
                      className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B1361]"
                    >
                      {termOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}{opt.isCurrent ? " · Current" : ""}
                        </option>
                      ))}
                      {termFilter === "custom" || fromDate || toDate ? (
                        <option value="custom">Custom date range</option>
                      ) : null}
                    </select>
                  </label>
                ) : null}
                <label className="inline-flex items-center gap-1.5 text-[#55536B] font-medium">
                  <span>From</span>
                  <input
                    type="date"
                    aria-label="Filter from date"
                    value={fromDate || (termFilter !== "custom" ? resolvedRange.from : "")}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setTermFilter("custom");
                      setPage(1);
                    }}
                    className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1.5 text-xs text-[#18153A]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#55536B] font-medium">
                  <span>To</span>
                  <input
                    type="date"
                    aria-label="Filter to date"
                    value={toDate || (termFilter !== "custom" ? resolvedRange.to : "")}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setTermFilter("custom");
                      setPage(1);
                    }}
                    className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1.5 text-xs text-[#18153A]"
                  />
                </label>
              </div>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D6E4] bg-[#FAFBFD] px-2.5 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                >
                  <RotateCcw aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
                  Clear filters
                </button>
              ) : null}
            </div>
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
            hasActiveFilters ? (
              <div className="rounded-2xl border border-dashed border-[#D4D6E4] bg-white p-10 text-center space-y-3">
                <p className="font-serif text-lg font-bold text-[#1B1361]">
                  No observations match your filters
                </p>
                <p className="text-xs text-[#55536B] max-w-md mx-auto">
                  Try clearing one or more filters or widening your date range to inspect saved observations.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                >
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Clear filters
                </button>
              </div>
            ) : (
              <EmptyState
                title="No lesson observations recorded yet"
                description={
                  canCreate
                    ? "Use the New observation tab to score your first classroom lesson."
                    : "Submitted classroom observations will appear here once recorded."
                }
                actionLabel={canCreate ? "Record new observation" : undefined}
                actionHref={canCreate ? "/observations?tab=rubric" : undefined}
              />
            )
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
                            {formatDateDMY(r.observedDate)}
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
                                <PdfLink href={r.rubricPdfUrl} label="PDF" />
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
            className="h-full w-full max-w-2xl overflow-y-auto overscroll-contain bg-white p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E6F0] pb-4">
              <div className="min-w-0 flex-1">
                <h2 className="font-serif text-xl font-bold text-[#1B1361]">
                  {selectedObs.teacherName}
                </h2>
                <p className="text-xs text-[#55536B] mt-1">
                  {formatDateDMY(selectedObs.observedDate)}
                  {selectedObs.timeIn || selectedObs.timeOut
                    ? ` · ${selectedObs.timeIn || "—"}–${selectedObs.timeOut || "—"}`
                    : ""}{" "}
                  · {selectedObs.reportingUnit}
                  {selectedObs.section ? ` (${selectedObs.section})` : ""} · Observed by{" "}
                  {selectedObs.observerName}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedObs.rubricPdfUrl ? (
                  <PdfLink href={selectedObs.rubricPdfUrl} label="Saved PDF" />
                ) : null}
                {details.length > 0 ? (
                  <button
                    type="button"
                    disabled={zipDownloading}
                    onClick={() => void handleDownloadBreakdownZip()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
                  >
                    <FileArchive aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {zipDownloading ? "Preparing ZIP…" : "Teacher & QA (.zip)"}
                  </button>
                ) : null}
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError("");
                      setConfirmDeleteOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-3 py-2 text-xs font-semibold text-[#B42318] hover:bg-[#FADBD8]"
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Delete
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedObs(null)}
                  aria-label="Close breakdown"
                  className="rounded-xl border border-[#E4E6F0] p-2 text-[#55536B] hover:bg-[#F6F7FB]"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {zipStatusMsg ? (
              <p role="status" aria-live="polite" className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3.5 py-2 text-xs font-medium text-[#1B1361]">
                {zipStatusMsg}
              </p>
            ) : null}

            {confirmDeleteOpen && canDelete ? (
              <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-4 text-xs text-[#7A1B12] space-y-2.5">
                <p className="font-bold">Delete this observation permanently?</p>
                <p>
                  This removes the observation record for{" "}
                  <strong>{selectedObs.teacherName}</strong> ({formatDateDMY(selectedObs.observedDate)}), its
                  indicator breakdown scores, and any attached PDF copy.
                </p>
                {deleteError ? (
                  <p className="font-semibold text-[#B42318]">{deleteError}</p>
                ) : null}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingObs}
                    onClick={() => void handleDeleteObservation()}
                    className="rounded-lg bg-[#B42318] px-3 py-1.5 font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    {deletingObs ? "Deleting…" : "Confirm delete"}
                  </button>
                  <button
                    type="button"
                    disabled={deletingObs}
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="rounded-lg border border-[#D4D6E4] bg-white px-3 py-1.5 font-semibold text-[#18153A]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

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

            {selectedObs.subject || selectedObs.className || selectedObs.lessonTitle || selectedObs.learnersCount ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 text-xs">
                <div>
                  <p className="text-[#55536B] font-medium">Subject</p>
                  <p className="font-semibold text-[#18153A] mt-0.5">{selectedObs.subject || "—"}</p>
                </div>
                <div>
                  <p className="text-[#55536B] font-medium">Class</p>
                  <p className="font-semibold text-[#18153A] mt-0.5">{selectedObs.className || "—"}</p>
                </div>
                <div>
                  <p className="text-[#55536B] font-medium">Learners</p>
                  <p className="font-semibold text-[#18153A] mt-0.5 tabular-nums">
                    {selectedObs.learnersCount ?? "—"}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[#55536B] font-medium">Observation type</p>
                  <p className="font-semibold text-[#18153A] mt-0.5">
                    {selectedObs.observationType || "—"}
                  </p>
                </div>
                {selectedObs.lessonTitle ? (
                  <div className="col-span-2 sm:col-span-4 border-t border-[#E4E6F0] pt-2.5">
                    <p className="text-[#55536B] font-medium">Lesson title</p>
                    <p className="font-semibold text-[#18153A] mt-0.5 break-words">
                      {selectedObs.lessonTitle}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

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
