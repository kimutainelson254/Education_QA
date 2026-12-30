"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  GitMerge,
  Printer,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  UserX,
  X,
} from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle, sanitizeDownloadName } from "@/lib/qa/print";
import { addDaysIso, todayNairobiIso, weekStartFor } from "@/lib/qa/rules";
import { SHARE_PALETTE, scoreBandColor } from "@/lib/qa/chart-colors";
import type { TermFilterOption } from "@/lib/qa/terms";
import type { ObserversPrintScope } from "./observers-print-report";
import {
  EmptyState,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";

const AvgScoreHorizontalChart = dynamic(
  () => import("./ui/charts").then((m) => m.AvgScoreHorizontalChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);
const LessonsObservedHorizontalChart = dynamic(
  () => import("./ui/charts").then((m) => m.LessonsObservedHorizontalChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);
const ScoreBandsDonutChart = dynamic(
  () => import("./ui/charts").then((m) => m.ScoreBandsDonutChart),
  { ssr: false, loading: () => <SkeletonCard rows={3} /> }
);
const ShareOfObservationsDonutChart = dynamic(
  () => import("./ui/charts").then((m) => m.ShareOfObservationsDonutChart),
  { ssr: false, loading: () => <SkeletonCard rows={3} /> }
);
const ObserversPrintReport = dynamic(
  () => import("./observers-print-report").then((m) => m.ObserversPrintReport),
  { ssr: false }
);

interface ObserverStatRow {
  name: string;
  title: string;
  lessons: number;
  target: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
  campusesCount: number;
  teachersCount: number;
  lastDate: string;
}

interface CampusStatRow {
  campus: string;
  lessons: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
}

interface TeacherCoverageRow {
  name: string;
  campus: string;
  section: string;
  track: string | null;
  trackLabel: string;
  observationsCount: number;
  avgPct: number | null;
  green: number;
  amber: number;
  red: number;
  lastDate: string | null;
  observers: string[];
}

interface TeacherChartStatRow {
  teacher: string;
  campus: string;
  section: string;
  lessons: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
}

interface SectionCoverageRow {
  section: string;
  totalTeachers: number;
  observedTeachers: number;
  unobservedTeachers: number;
  coveragePct: number;
  lessons: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
}

interface TrackCoverageRow {
  track: string;
  trackLabel: string;
  totalTeachers: number;
  observedTeachers: number;
  coveragePct: number;
  lessons: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
}

type ObserversTab = "coverage" | "observer" | "campus" | "charts" | "unobserved";
type PeriodPreset = "all" | "week" | "month" | "term" | "custom";
type SingleChartAxis = "teachers" | "sections" | "tracks" | "observers";

export function ObserversWorkspace() {
  const [tab, setTab] = useState<ObserversTab>("observer");
  const [hasExplicitTab, setHasExplicitTab] = useState(false);
  const [singleChartAxis, setSingleChartAxis] = useState<SingleChartAxis>("teachers");
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("all");
  const [termId, setTermId] = useState<string>("current");
  const [defaultTermId, setDefaultTermId] = useState<string>("current");
  const [termOptions, setTermOptions] = useState<TermFilterOption[]>([]);
  const [resolvedRange, setResolvedRange] = useState<{ from: string; to: string }>({
    from: "",
    to: "",
  });
  const [semesterComparison, setSemesterComparison] = useState<{
    yearLabel: string;
    semesters: Array<{
      id: string;
      name: string;
      start: string;
      end: string;
      lessons: number;
      avgPct: number | null;
      green: number;
      red: number;
      teachersObserved: number;
    }>;
  } | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [campus, setCampus] = useState("");
  const [observer, setObserver] = useState("");
  const [unobservedQuery, setUnobservedQuery] = useState("");
  const [coverageSectionFilter, setCoverageSectionFilter] = useState("");
  const [coverageTrackFilter, setCoverageTrackFilter] = useState("");
  const [coverageStatusFilter, setCoverageStatusFilter] = useState<"all" | "observed" | "unobserved">("all");
  const [coverageQuery, setCoverageQuery] = useState("");

  const [canEdit, setCanEdit] = useState(false);
  const [canObserveForm, setCanObserveForm] = useState(true);
  const [canViewAll, setCanViewAll] = useState(true);
  const [canViewUnobserved, setCanViewUnobserved] = useState(true);
  const [scopeMode, setScopeMode] = useState<"all" | "section" | "campus" | "self">("all");
  const [scopeLabel, setScopeLabel] = useState("");
  const [totalLessons, setTotalLessons] = useState(0);
  const [bands, setBands] = useState({ green: 0, amber: 0, red: 0 });
  const [campusOptions, setCampusOptions] = useState<string[]>([]);
  const [observerOptions, setObserverOptions] = useState<string[]>([]);
  const [observerStats, setObserverStats] = useState<ObserverStatRow[]>([]);
  const [campusStats, setCampusStats] = useState<CampusStatRow[]>([]);
  const [teacherStats, setTeacherStats] = useState<TeacherChartStatRow[]>([]);
  const [teacherCoverage, setTeacherCoverage] = useState<TeacherCoverageRow[]>([]);
  const [sectionCoverageStats, setSectionCoverageStats] = useState<SectionCoverageRow[]>([]);
  const [trackCoverageStats, setTrackCoverageStats] = useState<TrackCoverageRow[]>([]);
  const [suggestions, setSuggestions] = useState<Array<{ primary: string; candidate: string }>>([]);
  const [notObserved, setNotObserved] = useState<
    Array<{
      name: string;
      campus: string | null;
      section: string | null;
      track?: string | null;
      trackLabel?: string;
    }>
  >([]);
  const [expectedTrackLabel, setExpectedTrackLabel] = useState<string | null>(null);
  const [unobservedTrackFilter, setUnobservedTrackFilter] = useState<string>("");

  const [aiNarrative, setAiNarrative] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Manage observers modal state (Tidy / Merge names + Remove unauthorised observer)
  const [manageOpen, setManageOpen] = useState(false);
  const [manageTab, setManageTab] = useState<"merge" | "remove">("merge");
  const [manualKeep, setManualKeep] = useState("");
  const [manualAlias, setManualAlias] = useState("");
  const [removeTargetName, setRemoveTargetName] = useState("");

  // Remove unauthorized observer confirmation dialog state
  const [removingObserver, setRemovingObserver] = useState<ObserverStatRow | null>(null);
  const [deleteObsRecords, setDeleteObsRecords] = useState(true);
  const [busyMutation, setBusyMutation] = useState(false);
  const [printChartScope, setPrintChartScope] = useState<ObserversPrintScope>("all");

  const chartExportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (
      t === "coverage" ||
      t === "observer" ||
      t === "campus" ||
      t === "charts" ||
      t === "unobserved"
    ) {
      const timer = window.setTimeout(() => {
        setHasExplicitTab(true);
        setTab(t);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (periodPreset === "all" && termId !== "custom") {
        qs.set("term", termId);
      } else {
        qs.set("term", "custom");
        if (from) qs.set("from", from);
        if (to) qs.set("to", to);
      }
      if (campus) qs.set("campus", campus);
      if (observer) qs.set("observer", observer);
      const res = await fetch(`/api/people/observers?${qs.toString()}`);
      const json = (await res.json()) as {
        canEdit?: boolean;
        canObserveForm?: boolean;
        canViewAll?: boolean;
        canViewUnobserved?: boolean;
        scopeMode?: "all" | "section" | "campus" | "self";
        scopeLabel?: string;
        term?: {
          selectedId: string;
          defaultTermId: string;
          label: string;
          from: string;
          to: string;
          options: TermFilterOption[];
        };
        semesterComparison?: {
          yearLabel: string;
          semesters: Array<{
            id: string;
            name: string;
            start: string;
            end: string;
            lessons: number;
            avgPct: number | null;
            green: number;
            red: number;
            teachersObserved: number;
          }>;
        } | null;
        totalLessons?: number;
        bands?: { green: number; amber: number; red: number };
        campusOptions?: string[];
        observerOptions?: string[];
        observerStats?: ObserverStatRow[];
        campusStats?: CampusStatRow[];
        teacherStats?: TeacherChartStatRow[];
        teacherCoverage?: TeacherCoverageRow[];
        sectionCoverageStats?: SectionCoverageRow[];
        trackCoverageStats?: TrackCoverageRow[];
        suggestions?: Array<{ primary: string; candidate: string }>;
        notObservedTeachers?: Array<{
          name: string;
          campus: string | null;
          section: string | null;
          track?: string | null;
          trackLabel?: string;
        }>;
        expectedTrackLabel?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load observer statistics.");
      setCanEdit(Boolean(json.canEdit));
      setCanObserveForm(json.canObserveForm !== false);
      const viewAll = json.canViewAll !== false;
      const viewUnobserved = json.canViewUnobserved ?? viewAll;
      setCanViewAll(viewAll);
      setCanViewUnobserved(viewUnobserved);
      if (json.scopeMode) {
        setScopeMode(json.scopeMode);
        if (json.scopeMode === "campus" && !hasExplicitTab) {
          setTab((prev) => (prev === "observer" || prev === "campus" ? "coverage" : prev));
        }
      }
      setScopeLabel(json.scopeLabel || "");
      if (!viewUnobserved) {
        setTab((prev) => (prev === "unobserved" || prev === "coverage" ? "charts" : prev));
      }
      setTotalLessons(json.totalLessons || 0);
      setBands(json.bands || { green: 0, amber: 0, red: 0 });
      setCampusOptions(json.campusOptions || []);
      setObserverOptions(json.observerOptions || []);
      setObserverStats(json.observerStats || []);
      setCampusStats(json.campusStats || []);
      setTeacherStats(json.teacherStats || []);
      setTeacherCoverage(json.teacherCoverage || []);
      setSectionCoverageStats(json.sectionCoverageStats || []);
      setTrackCoverageStats(json.trackCoverageStats || []);
      setSuggestions(json.suggestions || []);
      setNotObserved(json.notObservedTeachers || []);
      setExpectedTrackLabel(json.expectedTrackLabel || null);
      if (json.term) {
        setTermOptions(json.term.options || []);
        setDefaultTermId(json.term.defaultTermId || "current");
        setResolvedRange({ from: json.term.from || "", to: json.term.to || "" });
      }
      setSemesterComparison(json.semesterComparison ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load observer statistics.");
    } finally {
      setLoading(false);
    }
  }, [periodPreset, termId, from, to, campus, observer, hasExplicitTab]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function handlePresetChange(next: PeriodPreset) {
    setPeriodPreset(next);
    const today = todayNairobiIso();
    if (next === "all") {
      if (termId === "custom") setTermId(defaultTermId || "current");
      setFrom("");
      setTo("");
    } else if (next === "week") {
      setTermId("custom");
      setFrom(weekStartFor(today));
      setTo(today);
    } else if (next === "month") {
      setTermId("custom");
      setFrom(`${today.slice(0, 7)}-01`);
      setTo(today);
    } else if (next === "term") {
      setTermId("custom");
      setFrom(addDaysIso(today, -89));
      setTo(today);
    }
  }

  // Exact figure-based instant narrative summary
  const instantNarrative = (() => {
    if (totalLessons === 0) return "No observations match the selected date range and filters.";
    const topCampus = campusStats[0];
    const greenPct = Math.round((bands.green / totalLessons) * 100);
    return `Across ${totalLessons} lesson observation(s) (${campus || "all campuses"}, ${
      observer || "all observers"
    }), ${bands.green} (${greenPct}%) scored Green (>=85%), ${bands.amber} scored Developing (50–84%), and ${bands.red} scored Red (<50%).${
      topCampus
        ? ` Most observed campus unit: ${topCampus.campus} (${topCampus.lessons} lessons, ${topCampus.avgPct}% avg).`
        : ""
    }`;
  })();

  async function generateAiSummary() {
    setLoadingAi(true);
    setErrorMsg("");
    try {
      const promptContext = `Summarise these observer and campus analytics concisely in 2-3 sentences:\n${instantNarrative}\nCampus breakdown: ${JSON.stringify(
        campusStats.slice(0, 6)
      )}`;
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "Observer Analytics",
          promptContext,
          scrubRoster: false,
        }),
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "AI summary unavailable.");
      setAiNarrative(json.text);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "AI summary failed.");
    } finally {
      setLoadingAi(false);
    }
  }

  function wrapCanvasText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number
  ): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines: string[] = [];
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) {
          // Fit remainder cleanly onto the final line with ellipsis only if needed
          const rest = [current, ...words.slice(i + 1)].join(" ");
          let clipped = rest;
          while (ctx.measureText(clipped).width > maxWidth && clipped.length > 4) {
            clipped = `${clipped.slice(0, -4).trimEnd()}…`;
          }
          lines.push(clipped);
          return lines;
        }
      }
    }
    lines.push(current);
    return lines;
  }

  function fitCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let s = text;
    while (s.length > 3 && ctx.measureText(`${s}…`).width > maxWidth) {
      s = s.slice(0, -1);
    }
    return `${s.trimEnd()}…`;
  }

  const singleSchoolMode = scopeMode === "campus" || Boolean(campus) || campusStats.length === 1;
  const activeSingleSchoolLabel =
    campus || (campusStats.length === 1 ? campusStats[0].campus : scopeLabel || "Selected School");

  const chartModel = useMemo(() => {
    if (!singleSchoolMode) {
      const items = campusStats.slice(0, 12);
      const cap1 = items[0]
        ? `${totalLessons} lessons observed across ${campusStats.length} units. Leader: ${items[0].campus} (${items[0].lessons}).`
        : "No matching observations for the current filter.";
      const cap2 = items[0]
        ? `${items[0].campus} accounts for ${Math.round((items[0].lessons / Math.max(1, totalLessons)) * 100)}% of observations (${items[0].lessons} of ${totalLessons}).`
        : "No matching observations for the current filter.";
      const cap3 = `Band totals: ${bands.green} Green (>= 85%), ${bands.amber} Amber (50–84%), ${bands.red} Red (< 50%).`;
      const best = [...items].sort((a, b) => b.avgPct - a.avgPct)[0];
      const cap4 = best
        ? `Highest mean score: ${best.campus} (${best.avgPct}%). Green = >= 85%, Amber = 50–84%, Red = < 50%.`
        : "No matching observations for the current filter.";

      return {
        isSingleSchool: false,
        barRows: items,
        scoreBarRows: [...items],
        donut2Rows: items.map((c, idx) => ({
          label: c.campus,
          value: c.lessons,
          color: SHARE_PALETTE[idx % SHARE_PALETTE.length],
        })),
        donut2Total: totalLessons,
        donut2Sublabel: "Total",
        titles: {
          c1: "1. Lessons Observed",
          c2: "2. Share of Observations",
          c3: "3. Score Band Distribution",
          c4: "4. Average Score (%)",
        },
        captions: { c1: cap1, c2: cap2, c3: cap3, c4: cap4 },
      };
    }

    const teacherBarRows = teacherStats.slice(0, 12).map((t) => ({
      campus: t.teacher,
      lessons: t.lessons,
      avgPct: t.avgPct,
    }));
    const sectionBarRows = sectionCoverageStats
      .filter((s) => s.lessons > 0)
      .map((s) => ({
        campus: s.section,
        lessons: s.lessons,
        avgPct: s.avgPct,
      }));
    const observerBarRows = observerStats.slice(0, 12).map((o) => ({
      campus: o.name,
      lessons: o.lessons,
      avgPct: o.avgPct,
    }));
    const trackBarRows = trackCoverageStats
      .filter((t) => t.lessons > 0)
      .map((t) => ({
        campus: t.trackLabel,
        lessons: t.lessons,
        avgPct: t.avgPct,
      }));

    const effectiveAxis: SingleChartAxis =
      singleChartAxis === "sections" && sectionBarRows.length > 0
        ? "sections"
        : singleChartAxis === "tracks" && trackBarRows.length > 0
          ? "tracks"
          : singleChartAxis === "observers" && observerBarRows.length > 0
            ? "observers"
            : teacherBarRows.length > 0
              ? "teachers"
              : observerBarRows.length > 0
                ? "observers"
                : "sections";

    const chosenRows =
      effectiveAxis === "sections"
        ? sectionBarRows
        : effectiveAxis === "tracks"
          ? trackBarRows
          : effectiveAxis === "observers"
            ? observerBarRows
            : teacherBarRows;

    const axisWord =
      effectiveAxis === "sections"
        ? "Section"
        : effectiveAxis === "tracks"
          ? "Track"
          : effectiveAxis === "observers"
            ? "Observer"
            : "Teacher";

    const scoreSorted = [...chosenRows].sort((a, b) => b.avgPct - a.avgPct);
    const obsCount = teacherCoverage.filter((t) => t.observationsCount > 0).length;
    const unobsCount = teacherCoverage.filter((t) => t.observationsCount === 0).length;
    const useCoverageDonut = teacherCoverage.length > 0;

    const donut2Rows = useCoverageDonut
      ? [
          { label: "Observed teachers", value: obsCount, color: "#4D7C0F" },
          { label: "Not yet observed", value: unobsCount, color: "#CA8A04" },
        ]
      : observerStats.slice(0, 8).map((o, idx) => ({
          label: o.name,
          value: o.lessons,
          color: SHARE_PALETTE[idx % SHARE_PALETTE.length],
        }));

    const donut2Total = useCoverageDonut ? teacherCoverage.length : totalLessons;
    const donut2Sublabel = useCoverageDonut ? "Teachers" : "Lessons";

    const cap1 = chosenRows[0]
      ? `${totalLessons} lesson(s) at ${activeSingleSchoolLabel} across ${chosenRows.length} ${axisWord.toLowerCase()}(s). Most observed: ${chosenRows[0].campus} (${chosenRows[0].lessons}).`
      : "No matching observations for the current filter.";
    const cap2 = useCoverageDonut
      ? `${obsCount} of ${teacherCoverage.length} ${expectedTrackLabel ? `${expectedTrackLabel} ` : ""}teachers observed (${Math.round((obsCount / Math.max(1, teacherCoverage.length)) * 100)}% coverage); ${unobsCount} pending.`
      : observerStats[0]
        ? `${observerStats[0].name} conducted ${observerStats[0].lessons} of ${totalLessons} observations.`
        : "No matching observations.";
    const cap3 = `Band totals: ${bands.green} Green (>= 85%), ${bands.amber} Amber (50–84%), ${bands.red} Red (< 50%).`;
    const best = scoreSorted[0];
    const cap4 = best
      ? `Highest average score: ${best.campus} (${best.avgPct}%). Green >= 85%, Amber 50–84%, Red < 50%.`
      : "No matching observations for the current filter.";

    return {
      isSingleSchool: true,
      barRows: chosenRows,
      scoreBarRows: scoreSorted,
      donut2Rows,
      donut2Total,
      donut2Sublabel,
      titles: {
        c1: `1. Lessons Observed by ${axisWord}`,
        c2: useCoverageDonut ? "2. Teacher Observation Coverage" : "2. Observations by Observer",
        c3: "3. Score Band Distribution",
        c4: `4. Average Score (%) by ${axisWord}`,
      },
      captions: { c1: cap1, c2: cap2, c3: cap3, c4: cap4 },
    };
  }, [
    singleSchoolMode,
    campusStats,
    teacherStats,
    sectionCoverageStats,
    trackCoverageStats,
    observerStats,
    teacherCoverage,
    singleChartAxis,
    totalLessons,
    bands,
    activeSingleSchoolLabel,
    expectedTrackLabel,
  ]);

  function drawChartPanelPng(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    pw: number,
    ph: number,
    chartNum: 1 | 2 | 3 | 4,
    title: string,
    caption: string
  ) {
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#E4E6F0";
    ctx.lineWidth = 1.5;
    ctx.fillRect(ox, oy, pw, ph);
    ctx.strokeRect(ox, oy, pw, ph);

    ctx.fillStyle = "#1B1361";
    ctx.font = "bold 14px Georgia, serif";
    ctx.fillText(title, ox + 16, oy + 26);

    const items = chartNum === 4 ? chartModel.scoreBarRows.slice(0, 12) : chartModel.barRows.slice(0, 12);
    if (chartNum === 1 || chartNum === 4) {
      const maxVal = chartNum === 1 ? Math.max(1, ...items.map((i) => i.lessons)) : 100;
      const left = ox + 215;
      const barWMax = pw - 275;
      items.forEach((it, idx) => {
        const y = oy + 44 + idx * 19;
        const val = chartNum === 1 ? it.lessons : it.avgPct;
        const bw = Math.max(4, Math.round((val / maxVal) * barWMax));
        ctx.fillStyle = "#18153A";
        ctx.font = "10.5px sans-serif";
        ctx.fillText(fitCanvasText(ctx, it.campus, 190), ox + 16, y + 11);
        ctx.fillStyle =
          chartNum === 1 ? SHARE_PALETTE[idx % SHARE_PALETTE.length] : scoreBandColor(val);
        ctx.fillRect(left, y, bw, 13);
        ctx.fillStyle = "#1B1361";
        ctx.font = "bold 10.5px sans-serif";
        ctx.fillText(chartNum === 1 ? String(val) : `${val}%`, left + bw + 6, y + 11);
      });
    } else if (chartNum === 2) {
      const dRows = chartModel.donut2Rows;
      const tot = Math.max(1, chartModel.donut2Total || dRows.reduce((s, i) => s + i.value, 0));
      const cx = ox + 115;
      const cy = oy + 150;
      const r = 72;
      let startAngle = -Math.PI / 2;
      dRows.forEach((it) => {
        if (it.value <= 0) return;
        const slice = (it.value / tot) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, startAngle, startAngle + slice);
        ctx.closePath();
        ctx.fillStyle = it.color;
        ctx.fill();
        startAngle += slice;
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#1B1361";
      ctx.font = "bold 15px Georgia, serif";
      const totalLabel = String(chartModel.donut2Total);
      const tw = ctx.measureText(totalLabel).width;
      ctx.fillText(totalLabel, cx - tw / 2, cy + 4);

      const rowStep = dRows.length > 10 ? 18 : 22;
      dRows.forEach((it, idx) => {
        const ly = oy + 44 + idx * rowStep;
        ctx.fillStyle = it.color;
        ctx.fillRect(ox + 210, ly, 10, 10);
        ctx.fillStyle = "#18153A";
        ctx.font = "10.5px sans-serif";
        const pct = Math.round((it.value / tot) * 100);
        ctx.fillText(
          `${fitCanvasText(ctx, it.label, 210)} — ${it.value} (${pct}%)`,
          ox + 226,
          ly + 9
        );
      });
    } else {
      const bandRows = [
        { label: "Green (>= 85%)", val: bands.green, col: "#4D7C0F" },
        { label: "Amber (50–84%)", val: bands.amber, col: "#CA8A04" },
        { label: "Red (< 50%)", val: bands.red, col: "#B91C1C" },
      ];
      const tot = Math.max(1, bands.green + bands.amber + bands.red);
      const cx = ox + 125;
      const cy = oy + 150;
      const r = 74;
      let startAngle = -Math.PI / 2;
      bandRows.forEach((b) => {
        const slice = (b.val / tot) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, startAngle, startAngle + slice);
        ctx.closePath();
        ctx.fillStyle = b.col;
        ctx.fill();
        startAngle += slice;
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#1B1361";
      ctx.font = "bold 16px Georgia, serif";
      const totalStr = String(totalLessons);
      const tw = ctx.measureText(totalStr).width;
      ctx.fillText(totalStr, cx - tw / 2, cy + 5);

      bandRows.forEach((b, idx) => {
        const ly = oy + 108 + idx * 32;
        ctx.fillStyle = b.col;
        ctx.fillRect(ox + 235, ly, 12, 12);
        ctx.fillStyle = "#18153A";
        ctx.font = "bold 11.5px sans-serif";
        const pct = Math.round((b.val / tot) * 100);
        ctx.fillText(`${b.label}: ${b.val} (${pct}%)`, ox + 255, ly + 10);
      });
    }

    ctx.fillStyle = "#F6F7FB";
    ctx.fillRect(ox + 10, oy + ph - 44, pw - 20, 34);
    ctx.fillStyle = "#374151";
    ctx.font = "11px sans-serif";
    const capLines = wrapCanvasText(ctx, caption, pw - 36, 2);
    capLines.forEach((line, idx) => {
      ctx.fillText(line, ox + 16, oy + ph - 28 + idx * 13);
    });
  }

  function downloadSinglePng(chartNum: 1 | 2 | 3 | 4, title: string, caption: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawChartPanelPng(ctx, 16, 16, 608, 328, chartNum, title, caption);
    const link = document.createElement("a");
    link.download = `${sanitizeDownloadName(`ELM_QA_Observer_Chart_${chartNum}_${campus || "All_Campuses"}`)}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  function downloadCombinedPng() {
    const canvas = document.createElement("canvas");
    const width = 1280;
    const measureCtx = canvas.getContext("2d");
    if (!measureCtx) return;

    measureCtx.font = "12.5px sans-serif";
    const summaryLines = wrapCanvasText(measureCtx, instantNarrative, width - 48, 2);
    measureCtx.font = "italic 12px sans-serif";
    const aiLines = aiNarrative
      ? wrapCanvasText(measureCtx, `AI Summary: ${aiNarrative}`, width - 48, 3)
      : [];

    const gridTop = 78 + summaryLines.length * 18 + 8;
    const footerHeight = aiLines.length > 0 ? aiLines.length * 17 + 22 : 16;
    canvas.width = width;
    canvas.height = gridTop + 332 + 18 + 332 + footerHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1B1361";
    ctx.fillRect(0, 0, canvas.width, 60);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 19px Georgia, serif";
    ctx.fillText(
      `ELM International Schools · Observer & Campus Analytics (${activeSingleSchoolLabel})`,
      24,
      37
    );

    ctx.fillStyle = "#18153A";
    ctx.font = "12.5px sans-serif";
    summaryLines.forEach((line, idx) => {
      ctx.fillText(line, 24, 82 + idx * 18);
    });

    drawChartPanelPng(ctx, 24, gridTop, 606, 332, 1, chartModel.titles.c1, chartModel.captions.c1);
    drawChartPanelPng(ctx, 650, gridTop, 606, 332, 2, chartModel.titles.c2, chartModel.captions.c2);
    drawChartPanelPng(ctx, 24, gridTop + 350, 606, 332, 3, chartModel.titles.c3, chartModel.captions.c3);
    drawChartPanelPng(ctx, 650, gridTop + 350, 606, 332, 4, chartModel.titles.c4, chartModel.captions.c4);

    if (aiLines.length > 0) {
      ctx.fillStyle = "#1B1361";
      ctx.font = "italic 12px sans-serif";
      const aiBaseY = gridTop + 350 + 332 + 22;
      aiLines.forEach((line, idx) => {
        ctx.fillText(line, 24, aiBaseY + idx * 17);
      });
    }

    const link = document.createElement("a");
    link.download = `${sanitizeDownloadName(`ELM_QA_Observers_All_Charts_${campus || "All_Campuses"}`)}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  function printChartsWithScope(nextScope: ObserversPrintScope, fileLabel: string) {
    flushSync(() => {
      setPrintChartScope(nextScope);
    });
    const reset = () => {
      setPrintChartScope("all");
    };
    window.addEventListener("afterprint", reset, { once: true });
    printWithTitle(fileLabel, "landscape");
    window.setTimeout(reset, 4500);
  }

  async function mergeSpelling(keepName: string, mergeAliasName: string) {
    setErrorMsg("");
    setNotice("");
    setBusyMutation(true);
    try {
      const res = await fetch("/api/people/observers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "merge", keepName, mergeAliasName }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not merge observer spelling.");
      setNotice(json.message || "Observer merged.");
      setManualKeep("");
      setManualAlias("");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not merge observer spelling.");
    } finally {
      setBusyMutation(false);
    }
  }

  async function confirmRemoveObserver() {
    if (!removingObserver) return;
    setBusyMutation(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/people/observers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          observerName: removingObserver.name,
          deleteObservations: deleteObsRecords,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not remove observer.");
      setNotice(json.message || `Removed "${removingObserver.name}".`);
      setRemovingObserver(null);
      if (observer === removingObserver.name) setObserver("");
      setRemoveTargetName("");
      setManageOpen(false);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not remove observer.");
    } finally {
      setBusyMutation(false);
    }
  }

  const filteredNotObserved = useMemo(() => {
    const q = unobservedQuery.trim().toLowerCase();
    return notObserved.filter((t) => {
      if (unobservedTrackFilter) {
        if (unobservedTrackFilter === "unassigned" && t.track) return false;
        if (unobservedTrackFilter !== "unassigned" && t.track !== unobservedTrackFilter) return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.campus || "").toLowerCase().includes(q) ||
        (t.section || "").toLowerCase().includes(q) ||
        (t.trackLabel || "").toLowerCase().includes(q)
      );
    });
  }, [notObserved, unobservedQuery, unobservedTrackFilter]);

  const effectiveFrom = periodPreset === "all" && termId !== "custom" ? resolvedRange.from : from;
  const effectiveTo = periodPreset === "all" && termId !== "custom" ? resolvedRange.to : to;

  const observersPdfName = `ELM_QA_Observers_${tab}_${campus || "All_Campuses"}${
    effectiveFrom ? `_${formatDateDMY(effectiveFrom)}` : ""
  }`;

  const printOrientationMode = tab === "charts" ? "landscape" : "portrait";

  const weightedAvgPct =
    campusStats.length > 0 && totalLessons > 0
      ? Math.round(
          (campusStats.reduce((s, c) => s + c.avgPct * c.lessons, 0) / totalLessons) * 10
        ) / 10
      : 0;

  return (
    <div className="space-y-5">
      <PrintOrientation orientation={printOrientationMode} />

      {/* Header matching screenshot */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              {scopeMode === "self"
                ? "My Charts & Observations"
                : scopeMode === "campus"
                  ? "Campus Analytics & Teacher Coverage"
                  : "Observers"}
            </h1>
            {scopeLabel ? (
              <span className="rounded-full border border-[#D4D6E4] bg-[#F6F7FB] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B1361]">
                {scopeLabel}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-[#55536B]">
            {canViewAll
              ? "Track lessons observed by observer and campus, explore visual charts, and follow up on unobserved teachers."
              : scopeMode === "section"
                ? "Explore observation totals and visual charts for you and your section members."
                : "Explore your own observation totals, campus breakdown, and downloadable visual charts."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === "charts" ? (
            <button
              type="button"
              onClick={downloadCombinedPng}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Download PNG
            </button>
          ) : null}
          <button
            type="button"
            onClick={() =>
              tab === "charts"
                ? printChartsWithScope("all", observersPdfName)
                : printWithTitle(observersPdfName, printOrientationMode)
            }
            title={
              tab === "charts"
                ? "Save or print all 4 charts on a single 2×2 landscape PDF page"
                : "Save or print this view as PDF"
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Filter Toolbar + 4 Clean Navigation Pills matching uploaded screenshot */}
      <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7 text-xs items-end">
          <label className="space-y-1 font-semibold">
            Academic Term
            <select
              aria-label="Select academic term or year"
              value={
                periodPreset === "all" && termId !== "custom"
                  ? termId === "current"
                    ? defaultTermId
                    : termId
                  : "custom"
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val === "custom") {
                  setTermId("custom");
                  setPeriodPreset("custom");
                } else {
                  setTermId(val);
                  setPeriodPreset("all");
                  setFrom("");
                  setTo("");
                }
              }}
              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-semibold text-[#1B1361]"
            >
              {termOptions.length > 0 ? (
                termOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}{opt.isCurrent ? " · Current" : ""}
                  </option>
                ))
              ) : (
                <option value="current">Current semester</option>
              )}
              {periodPreset !== "all" || termId === "custom" ? (
                <option value="custom">Custom / Quick range</option>
              ) : null}
            </select>
          </label>

          <label className="space-y-1 font-semibold">
            Quick Period
            <select
              value={periodPreset}
              onChange={(e) => handlePresetChange(e.target.value as PeriodPreset)}
              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
            >
              <option value="all">Selected academic term</option>
              <option value="week">This week</option>
              <option value="month">This month</option>
              <option value="term">Last 90 days</option>
              <option value="custom">Custom range</option>
            </select>
          </label>

          <label className="space-y-1 font-semibold">
            From {effectiveFrom ? `(${formatDateDMY(effectiveFrom)})` : ""}
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => {
                setFrom(e.target.value);
                setTermId("custom");
                setPeriodPreset("custom");
              }}
              className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
            />
          </label>

          <label className="space-y-1 font-semibold">
            To {effectiveTo ? `(${formatDateDMY(effectiveTo)})` : ""}
            <input
              type="date"
              value={effectiveTo}
              onChange={(e) => {
                setTo(e.target.value);
                setTermId("custom");
                setPeriodPreset("custom");
              }}
              className="w-full rounded-xl border border-[#D4D6E4] px-3 py-2 font-normal"
            />
          </label>

          <label className="space-y-1 font-semibold">
            Campus
            <select
              value={campus}
              onChange={(e) => setCampus(e.target.value)}
              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
            >
              <option value="">All campuses</option>
              {campusOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 font-semibold">
            Observer
            <select
              value={observer}
              onChange={(e) => setObserver(e.target.value)}
              className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
            >
              <option value="">All observers</option>
              {observerOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
            >
              Show
            </button>
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setManageTab("merge");
                  setManageOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-bold ${
                  suggestions.length > 0
                    ? "border-[#EBDDA8] bg-[#FDF9EE] text-[#8A5300]"
                    : "border-[#D4D6E4] bg-white text-[#1B1361] hover:bg-[#EEEDF7]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                Manage observers
                {suggestions.length > 0 ? ` (${suggestions.length})` : ""}
              </button>
            ) : null}
          </div>
        </div>

        {/* Sub-navigation pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#F0F1F7] text-xs font-bold">
          {canViewUnobserved ? (
            <button
              type="button"
              onClick={() => {
                setHasExplicitTab(true);
                setTab("coverage");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 transition-colors ${
                tab === "coverage"
                  ? "bg-[#1B1361] text-white shadow-sm"
                  : "border border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Teacher Coverage
              <span className="opacity-80">({teacherCoverage.length})</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setHasExplicitTab(true);
              setTab("observer");
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 transition-colors ${
              tab === "observer"
                ? "bg-[#1B1361] text-white shadow-sm"
                : "border border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
            }`}
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
            By Observer
            <span className="opacity-80">({observerStats.length})</span>
          </button>

          {scopeMode !== "campus" ? (
            <button
              type="button"
              onClick={() => {
                setHasExplicitTab(true);
                setTab("campus");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 transition-colors ${
                tab === "campus"
                  ? "bg-[#1B1361] text-white shadow-sm"
                  : "border border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              By Campus
              <span className="opacity-80">({campusStats.length})</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setHasExplicitTab(true);
              setTab("charts");
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 transition-colors ${
              tab === "charts"
                ? "bg-[#1B1361] text-white shadow-sm"
                : "border border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.75} />
            Graphics &amp; Charts
          </button>

          {canViewUnobserved ? (
            <button
              type="button"
              onClick={() => {
                setHasExplicitTab(true);
                setTab("unobserved");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 transition-colors ${
                tab === "unobserved"
                  ? "bg-[#1B1361] text-white shadow-sm"
                  : "border border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
              }`}
            >
              <UserX className="h-3.5 w-3.5" strokeWidth={1.75} />
              Not Observed
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  tab === "unobserved"
                    ? "bg-white/20 text-white"
                    : notObserved.length > 0
                      ? "bg-[#FDF9EE] text-[#8A5300] border border-[#EBDDA8]"
                      : "bg-[#EEF6E2] text-[#24400A]"
                }`}
              >
                {notObserved.length}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? <UxErrorBanner title="Observer analytics error." reason={errorMsg} /> : null}

      {tab !== "charts" ? (
        <PrintLetterhead
          title={
            tab === "campus"
              ? "Campus Observation Summary"
              : tab === "unobserved"
                ? "Active Teachers Not Yet Observed"
                : "Observer Activity Leaderboard"
          }
          subtitle={`${campus || "All campuses"} · ${observer || "All observers"}`}
          meta={`Range: ${effectiveFrom ? formatDateDMY(effectiveFrom) : "All dates"} – ${effectiveTo ? formatDateDMY(effectiveTo) : "Present"}`}
        />
      ) : null}

      {loading ? (
        <SkeletonCard rows={6} />
      ) : (
        <>
          {semesterComparison && semesterComparison.semesters.length >= 2 ? (
            <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                  Academic Year {semesterComparison.yearLabel}: Semester comparison
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const yOpt = termOptions.find(
                      (o) => o.kind === "year" && o.yearLabel === semesterComparison.yearLabel
                    );
                    if (yOpt) {
                      setTermId(yOpt.id);
                      setPeriodPreset("all");
                      setFrom("");
                      setTo("");
                    }
                  }}
                  className="text-xs font-semibold text-[#1B1361] hover:underline"
                >
                  View full year {semesterComparison.yearLabel}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {semesterComparison.semesters.map((sem) => {
                  const active =
                    periodPreset === "all" &&
                    (termId === sem.id || (termId === "current" && defaultTermId === sem.id));
                  return (
                    <button
                      key={sem.id}
                      type="button"
                      onClick={() => {
                        setTermId(sem.id);
                        setPeriodPreset("all");
                        setFrom("");
                        setTo("");
                      }}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        active
                          ? "border-2 border-[#1B1361] bg-[#EEEDF7]/60"
                          : "border-[#E4E6F0] bg-[#FAFBFD] hover:border-[#1B1361]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1B1361]">{sem.name}</span>
                        <span className="text-[11px] text-[#55536B] tabular-nums">
                          {formatDateDMY(sem.start)} – {formatDateDMY(sem.end)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                        <span className="font-semibold text-[#18153A]">
                          {sem.lessons} lessons
                        </span>
                        <span className="text-[#55536B]">
                          Avg:{" "}
                          <strong className="text-[#1B1361]">
                            {sem.avgPct !== null ? `${sem.avgPct}%` : "0%"}
                          </strong>
                        </span>
                        <span className="text-[#55536B]">
                          Teachers: <strong>{sem.teachersObserved}</strong>
                        </span>
                        <span className="text-[#24400A]">{sem.green} green</span>
                        {sem.red > 0 ? (
                          <span className="text-[#B42318] font-semibold">{sem.red} red</span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Tab 1: By Observer */}
          {tab === "observer" ? (
            observerStats.length === 0 ? (
              <EmptyState
                title="No observer records match this filter"
                description="Widen the date range or switch Campus / Observer filters above."
              />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#EEEDF7] text-[#1B1361]">
                    <tr>
                      <th className="p-3 text-left">Observer</th>
                      <th className="p-3 text-right">Observed</th>
                      <th className="p-3 text-right">Avg %</th>
                      <th className="p-3 text-center">Bands (G / A / R)</th>
                      <th className="p-3 text-right">Teachers</th>
                      <th className="p-3 text-right">Last observation</th>
                      <th className="no-print p-3 text-right">Charts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6F0]">
                    {observerStats.map((o) => (
                      <tr key={o.name} className="hover:bg-[#F6F7FB]">
                        <td className="p-3">
                          <p className="font-semibold text-[#18153A]">{o.name}</p>
                          <p className="text-[11px] text-[#55536B]">{o.title || "Observer"}</p>
                        </td>
                        <td className="p-3 text-right font-bold tabular-nums">{o.lessons}</td>
                        <td className="p-3 text-right tabular-nums">
                          <StatusBadge
                            label={`${o.avgPct}%`}
                            tone={o.avgPct >= 85 ? "green" : o.avgPct < 50 ? "red" : "amber"}
                          />
                        </td>
                        <td className="p-3 text-center tabular-nums">
                          <span className="text-[#15803D] font-semibold">{o.green}</span> /{" "}
                          <span className="text-[#8A5300] font-semibold">{o.amber}</span> /{" "}
                          <span className="text-[#B42318] font-semibold">{o.red}</span>
                        </td>
                        <td className="p-3 text-right tabular-nums">{o.teachersCount}</td>
                        <td className="p-3 text-right tabular-nums text-[#55536B]">
                          {formatDateDMY(o.lastDate)}
                        </td>
                        <td className="no-print p-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setObserver(o.name);
                              setTab("charts");
                            }}
                            className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                          >
                            Charts
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {/* Tab 2: By Campus */}
          {tab === "campus" ? (
            campusStats.length === 0 ? (
              <EmptyState
                title="No campus observations match this filter"
                description="Widen the date range or clear the observer filter above."
              />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#EEEDF7] text-[#1B1361]">
                    <tr>
                      <th className="p-3 text-left">Campus unit</th>
                      <th className="p-3 text-right">Lessons observed</th>
                      <th className="p-3 text-right">Share</th>
                      <th className="p-3 text-right">Avg score</th>
                      <th className="p-3 text-center">Bands (G / A / R)</th>
                      <th className="no-print p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6F0]">
                    {campusStats.map((c) => {
                      const sharePct = Math.round((c.lessons / Math.max(1, totalLessons)) * 100);
                      return (
                        <tr key={c.campus} className="hover:bg-[#F6F7FB]">
                          <td className="p-3 font-semibold text-[#18153A]">{c.campus}</td>
                          <td className="p-3 text-right font-bold tabular-nums">{c.lessons}</td>
                          <td className="p-3 text-right tabular-nums text-[#55536B]">{sharePct}%</td>
                          <td className="p-3 text-right tabular-nums">
                            <StatusBadge
                              label={`${c.avgPct}%`}
                              tone={c.avgPct >= 85 ? "green" : c.avgPct < 50 ? "red" : "amber"}
                            />
                          </td>
                          <td className="p-3 text-center tabular-nums">
                            <span className="text-[#15803D] font-semibold">{c.green}</span> /{" "}
                            <span className="text-[#8A5300] font-semibold">{c.amber}</span> /{" "}
                            <span className="text-[#B42318] font-semibold">{c.red}</span>
                          </td>
                          <td className="no-print p-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCampus(c.campus);
                                setTab("charts");
                              }}
                              className="rounded-lg border border-[#CFCDE0] bg-white px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                            >
                              Charts
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCampus(c.campus);
                                setTab("unobserved");
                              }}
                              className="rounded-lg border border-[#D4D6E4] bg-white px-2.5 py-1 font-semibold text-[#55536B] hover:bg-[#F6F7FB]"
                            >
                              Not observed
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-[#FAFBFD] border-t border-[#E4E6F0] font-bold text-[#1B1361]">
                    <tr>
                      <td className="p-3">All filtered campuses ({campusStats.length})</td>
                      <td className="p-3 text-right tabular-nums">{totalLessons}</td>
                      <td className="p-3 text-right tabular-nums">100%</td>
                      <td className="p-3 text-right tabular-nums">{weightedAvgPct}%</td>
                      <td className="p-3 text-center tabular-nums">
                        {bands.green} / {bands.amber} / {bands.red}
                      </td>
                      <td className="no-print p-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          ) : null}

          {/* Tab 0: Teacher Coverage by Section */}
          {tab === "coverage" && canViewUnobserved ? (
            (() => {
              const totalExpected = teacherCoverage.length;
              const observedTotal = teacherCoverage.filter((t) => t.observationsCount > 0).length;
              const pendingTotal = totalExpected - observedTotal;
              const overallCovPct = totalExpected
                ? Math.round((observedTotal / totalExpected) * 100)
                : 0;
              const qLow = coverageQuery.trim().toLowerCase();
              const filteredCoverage = teacherCoverage.filter((t) => {
                if (coverageSectionFilter && t.section !== coverageSectionFilter) return false;
                if (coverageTrackFilter) {
                  if (coverageTrackFilter === "unassigned" && t.track) return false;
                  if (coverageTrackFilter !== "unassigned" && t.track !== coverageTrackFilter) {
                    return false;
                  }
                }
                if (coverageStatusFilter === "observed" && t.observationsCount === 0) return false;
                if (coverageStatusFilter === "unobserved" && t.observationsCount > 0) return false;
                if (
                  qLow &&
                  !t.name.toLowerCase().includes(qLow) &&
                  !t.section.toLowerCase().includes(qLow) &&
                  !t.campus.toLowerCase().includes(qLow)
                ) {
                  return false;
                }
                return true;
              });

              return (
                <div className="space-y-4">
                  {/* Coverage KPI strip */}
                  <div className="grid gap-3 sm:grid-cols-4 text-xs">
                    <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm">
                      <p className="font-semibold text-[#55536B]">
                        Expected {expectedTrackLabel ? `${expectedTrackLabel} ` : ""}teachers
                      </p>
                      <p className="mt-1 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                        {totalExpected}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2]/60 p-4 shadow-sm">
                      <p className="font-semibold text-[#24400A]">Observed in period</p>
                      <p className="mt-1 font-serif text-2xl font-bold text-[#24400A] tabular-nums">
                        {observedTotal}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#EBDDA8] bg-[#FDF8E7]/70 p-4 shadow-sm">
                      <p className="font-semibold text-[#7A5F0A]">Not yet observed</p>
                      <p className="mt-1 font-serif text-2xl font-bold text-[#7A5F0A] tabular-nums">
                        {pendingTotal}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#CFCDE0] bg-[#EEEDF7]/60 p-4 shadow-sm">
                      <p className="font-semibold text-[#1B1361]">Coverage rate</p>
                      <p className="mt-1 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                        {overallCovPct}%
                      </p>
                    </div>
                  </div>

                  {/* Track Breakdown Cards (shows English Medium + Arabic QUASO + Somali QUASO for campus leaders) */}
                  {!expectedTrackLabel && trackCoverageStats.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      {trackCoverageStats.map((trk) => {
                        const selected = coverageTrackFilter === trk.track;
                        const subLabel =
                          trk.track === "English"
                            ? "Headteacher / Principal & English QUASO"
                            : trk.track === "Arabic"
                              ? "QUASO Arabic (Arabic, Tafsir, Quran)"
                              : "QUASO Somali (Somali Language)";
                        return (
                          <button
                            key={trk.track}
                            type="button"
                            onClick={() =>
                              setCoverageTrackFilter(selected ? "" : trk.track)
                            }
                            className={`text-left rounded-2xl border p-4 transition-all shadow-sm space-y-1.5 ${
                              selected
                                ? "border-2 border-[#C9A227] bg-[#FDF8E7]"
                                : "border-[#E4E6F0] bg-white hover:border-[#CFCDE0]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-serif text-sm font-bold text-[#1B1361]">
                                {trk.trackLabel}
                              </span>
                              <StatusBadge
                                label={trk.lessons > 0 ? `${trk.avgPct}% avg` : "No obs yet"}
                                tone={
                                  trk.lessons === 0
                                    ? "neutral"
                                    : trk.avgPct >= 85
                                      ? "green"
                                      : trk.avgPct < 50
                                        ? "red"
                                        : "amber"
                                }
                              />
                            </div>
                            <p className="text-[11px] text-[#55536B]">{subLabel}</p>
                            <p className="text-[11px] font-semibold text-[#18153A] tabular-nums">
                              {trk.lessons} lesson(s) · {trk.observedTeachers} / {trk.totalTeachers} teachers observed ({trk.coveragePct}%)
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Interactive per-section breakdown cards */}
                  {sectionCoverageStats.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                      {sectionCoverageStats.map((sec) => {
                        const selected = coverageSectionFilter === sec.section;
                        return (
                          <button
                            key={sec.section}
                            type="button"
                            onClick={() =>
                              setCoverageSectionFilter(selected ? "" : sec.section)
                            }
                            className={`text-left rounded-2xl border p-4 transition-all shadow-sm space-y-2 ${
                              selected
                                ? "border-2 border-[#1B1361] bg-[#EEEDF7]/70"
                                : "border-[#E4E6F0] bg-white hover:border-[#CFCDE0]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-serif text-sm font-bold text-[#1B1361]">
                                {sec.section}
                              </span>
                              <StatusBadge
                                label={`${sec.coveragePct}%`}
                                tone={
                                  sec.coveragePct >= 85
                                    ? "green"
                                    : sec.coveragePct < 50
                                      ? "amber"
                                      : "navy"
                                }
                              />
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#E4E6F0] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#1B1361]"
                                style={{ width: `${sec.coveragePct}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-[#55536B] tabular-nums">
                              <strong>{sec.observedTeachers}</strong> / {sec.totalTeachers} observed ·{" "}
                              {sec.unobservedTeachers} pending
                              {sec.lessons > 0 ? ` · ${sec.avgPct}% avg` : ""}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Section + Status filter bar */}
                  <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Filter teacher coverage by section"
                        value={coverageSectionFilter}
                        onChange={(e) => setCoverageSectionFilter(e.target.value)}
                        className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-semibold text-[#1B1361]"
                      >
                        <option value="">All sections</option>
                        {sectionCoverageStats.map((s) => (
                          <option key={s.section} value={s.section}>
                            {s.section} ({s.observedTeachers}/{s.totalTeachers})
                          </option>
                        ))}
                      </select>

                      {!expectedTrackLabel ? (
                        <select
                          aria-label="Filter teacher coverage by track"
                          value={coverageTrackFilter}
                          onChange={(e) => setCoverageTrackFilter(e.target.value)}
                          className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-semibold text-[#1B1361]"
                        >
                          <option value="">All school tracks</option>
                          <option value="English">English Medium</option>
                          <option value="Arabic">Arabic (QUASO Arabic)</option>
                          <option value="Somali">Somali (QUASO Somali)</option>
                          <option value="unassigned">Untagged</option>
                        </select>
                      ) : null}

                      <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-1 font-semibold">
                        {(
                          [
                            { key: "all", label: `All (${totalExpected})` },
                            { key: "observed", label: `Observed (${observedTotal})` },
                            { key: "unobserved", label: `Not observed (${pendingTotal})` },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.key}
                            type="button"
                            onClick={() => setCoverageStatusFilter(st.key)}
                            className={`rounded-lg px-3 py-1 transition-colors ${
                              coverageStatusFilter === st.key
                                ? "bg-[#1B1361] text-white"
                                : "text-[#55536B]"
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="relative min-w-[220px]">
                      <Search
                        className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[#55536B]"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        value={coverageQuery}
                        onChange={(e) => setCoverageQuery(e.target.value)}
                        placeholder="Search teacher or section..."
                        className="w-full rounded-xl border border-[#D4D6E4] pl-8 pr-3 py-1.5"
                      />
                    </div>
                  </div>

                  {filteredCoverage.length === 0 ? (
                    <EmptyState
                      title="No teachers match this section filter"
                      description="Try clearing the section or status filter above."
                    />
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[#EEEDF7] text-[#1B1361]">
                          <tr>
                            <th className="p-3 text-left">Teacher</th>
                            <th className="p-3 text-left">Section</th>
                            <th className="p-3 text-center">Times observed</th>
                            <th className="p-3 text-right">Avg score</th>
                            <th className="p-3 text-left">Last observed</th>
                            {canObserveForm ? (
                              <th className="no-print p-3 text-right">Action</th>
                            ) : null}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E6F0]">
                          {filteredCoverage.map((t, idx) => (
                            <tr key={`${t.name}-${t.section}-${idx}`} className="hover:bg-[#F6F7FB]">
                              <td className="p-3">
                                <p className="font-semibold text-[#18153A]">{t.name}</p>
                                <p className="text-[11px] text-[#55536B]">
                                  {t.campus} · {t.trackLabel}
                                </p>
                              </td>
                              <td className="p-3 text-[#55536B] font-medium">{t.section}</td>
                              <td className="p-3 text-center">
                                {t.observationsCount === 0 ? (
                                  <StatusBadge label="0 · Not observed" tone="amber" />
                                ) : (
                                  <StatusBadge
                                    label={`${t.observationsCount} lesson${t.observationsCount === 1 ? "" : "s"}`}
                                    tone="green"
                                  />
                                )}
                              </td>
                              <td className="p-3 text-right tabular-nums">
                                {t.avgPct !== null ? (
                                  <StatusBadge
                                    label={`${t.avgPct}%`}
                                    tone={
                                      t.avgPct >= 85 ? "green" : t.avgPct < 50 ? "red" : "amber"
                                    }
                                  />
                                ) : (
                                  <span className="text-[#55536B]">—</span>
                                )}
                              </td>
                              <td className="p-3 text-[#55536B]">
                                {t.lastDate ? (
                                  <>
                                    <span className="tabular-nums">{formatDateDMY(t.lastDate)}</span>
                                    {t.observers.length > 0 ? (
                                      <p className="text-[10px] truncate max-w-[180px]">
                                        by {t.observers.join(", ")}
                                      </p>
                                    ) : null}
                                  </>
                                ) : (
                                  "—"
                                )}
                              </td>
                              {canObserveForm ? (
                                <td className="no-print p-3 text-right">
                                  <Link
                                    href="/observations?tab=rubric"
                                    className="inline-flex items-center gap-1 rounded-full border border-[#C9A227] bg-[#FDF8E7] px-3 py-1 font-bold text-[#1B1361] hover:bg-[#FAF0CD]"
                                  >
                                    <Eye className="h-3 w-3" strokeWidth={1.75} />
                                    {t.observationsCount === 0 ? "Observe" : "Observe again"}
                                  </Link>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()
          ) : null}

          {/* Tab 3: Graphics & Charts */}
          {tab === "charts" ? (
            <>
              {/* Unified 1-page 2x2 A4 landscape sheet (or chosen single chart) used ONLY when printing */}
              <ObserversPrintReport
                scope={printChartScope}
                campusLabel={activeSingleSchoolLabel}
                observerLabel={observer || "All observers"}
                rangeLabel={`${effectiveFrom ? formatDateDMY(effectiveFrom) : "All dates"} – ${effectiveTo ? formatDateDMY(effectiveTo) : "Present"}`}
                totalLessons={totalLessons}
                bands={bands}
                campusStats={campusStats}
                barRows={chartModel.barRows}
                donut2Rows={chartModel.donut2Rows}
                donut2Total={chartModel.donut2Total}
                donut2Sublabel={chartModel.donut2Sublabel}
                chartTitles={chartModel.titles}
                instantNarrative={instantNarrative}
                aiNarrative={aiNarrative}
                captions={chartModel.captions}
              />

              <div ref={chartExportRef} className="no-print space-y-6">
                {/* Narrative Explanation Card + Single-School Bar Axis Switcher */}
                <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-serif text-base font-bold text-[#1B1361]">
                        Chart explanation &amp; figures summary
                      </h2>
                      {chartModel.isSingleSchool ? (
                        <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-0.5 text-[11px] font-bold">
                          {(
                            [
                              { key: "teachers", label: "By Teacher" },
                              { key: "sections", label: "By Section" },
                              { key: "tracks", label: "By Track" },
                              { key: "observers", label: "By Observer" },
                            ] as const
                          ).map((ax) => (
                            <button
                              key={ax.key}
                              type="button"
                              onClick={() => setSingleChartAxis(ax.key)}
                              className={`rounded-lg px-2.5 py-1 transition-colors ${
                                singleChartAxis === ax.key
                                  ? "bg-[#1B1361] text-white"
                                  : "text-[#55536B] hover:text-[#1B1361]"
                              }`}
                            >
                              {ax.label}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={loadingAi}
                      onClick={() => void generateAiSummary()}
                      className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361]"
                    >
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {loadingAi ? "Generating AI..." : "Generate AI narrative"}
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#18153A]">{instantNarrative}</p>
                  {aiNarrative ? (
                    <p className="rounded-xl bg-[#F6F7FB] p-3 text-xs leading-relaxed text-[#1B1361]">
                      <strong>AI Narrative:</strong> {aiNarrative}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Chart 1 */}
                  <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                        {chartModel.titles.c1}
                      </h2>
                      <div className="no-print flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            downloadSinglePng(1, chartModel.titles.c1, chartModel.captions.c1)
                          }
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printChartsWithScope(
                              1,
                              `ELM_QA_Observer_Chart_1_${campus || "All_Campuses"}${
                                effectiveFrom ? `_${formatDateDMY(effectiveFrom)}` : ""
                              }`
                            )
                          }
                          title="Download only Chart 1 as a 1-page landscape PDF"
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PDF
                        </button>
                      </div>
                    </div>
                    <LessonsObservedHorizontalChart data={chartModel.barRows} />
                    <p className="rounded-lg border-l-4 border-[#1B1361] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                      {chartModel.captions.c1}
                    </p>
                  </div>

                  {/* Chart 2 */}
                  <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                        {chartModel.titles.c2}
                      </h2>
                      <div className="no-print flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            downloadSinglePng(2, chartModel.titles.c2, chartModel.captions.c2)
                          }
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printChartsWithScope(
                              2,
                              `ELM_QA_Observer_Chart_2_${campus || "All_Campuses"}${
                                effectiveFrom ? `_${formatDateDMY(effectiveFrom)}` : ""
                              }`
                            )
                          }
                          title="Download only Chart 2 as a 1-page landscape PDF"
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PDF
                        </button>
                      </div>
                    </div>
                    <ShareOfObservationsDonutChart
                      data={chartModel.donut2Rows.map((d) => ({
                        campus: d.label,
                        lessons: d.value,
                        color: d.color,
                      }))}
                      centerValue={chartModel.donut2Total}
                      centerSublabel={chartModel.donut2Sublabel}
                    />
                    <p className="rounded-lg border-l-4 border-[#8BBD42] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                      {chartModel.captions.c2}
                    </p>
                  </div>

                  {/* Chart 3 */}
                  <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                        {chartModel.titles.c3}
                      </h2>
                      <div className="no-print flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            downloadSinglePng(3, chartModel.titles.c3, chartModel.captions.c3)
                          }
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printChartsWithScope(
                              3,
                              `ELM_QA_Observer_Chart_3_${campus || "All_Campuses"}${
                                effectiveFrom ? `_${formatDateDMY(effectiveFrom)}` : ""
                              }`
                            )
                          }
                          title="Download only Chart 3 as a 1-page landscape PDF"
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PDF
                        </button>
                      </div>
                    </div>
                    <ScoreBandsDonutChart
                      green={bands.green}
                      amber={bands.amber}
                      red={bands.red}
                    />
                    <p className="rounded-lg border-l-4 border-[#C9A227] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                      {chartModel.captions.c3}
                    </p>
                  </div>

                  {/* Chart 4 */}
                  <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                        {chartModel.titles.c4}
                      </h2>
                      <div className="no-print flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            downloadSinglePng(4, chartModel.titles.c4, chartModel.captions.c4)
                          }
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printChartsWithScope(
                              4,
                              `ELM_QA_Observer_Chart_4_${campus || "All_Campuses"}${
                                effectiveFrom ? `_${formatDateDMY(effectiveFrom)}` : ""
                              }`
                            )
                          }
                          title="Download only Chart 4 as a 1-page landscape PDF"
                          className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          PDF
                        </button>
                      </div>
                    </div>
                    <AvgScoreHorizontalChart data={chartModel.scoreBarRows} />
                    <p className="rounded-lg border-l-4 border-[#C9A227] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                      {chartModel.captions.c4}
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {/* Tab 4: Not Observed Teachers */}
          {tab === "unobserved" ? (
            <div className="space-y-4">
              <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-[#1B1361]">
                    Active {expectedTrackLabel ? `${expectedTrackLabel} ` : ""}teachers not yet observed ({filteredNotObserved.length})
                  </p>
                  <p className="text-[#55536B]">
                    {expectedTrackLabel
                      ? `Showing only ${expectedTrackLabel} teachers you are expected to observe`
                      : "Teachers with 0 recorded lessons"}{" "}
                    in {campus || "all campuses"} for{" "}
                    {from ? `${formatDateDMY(from)} – ${formatDateDMY(to)}` : "the selected semester filter"}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!expectedTrackLabel ? (
                    <select
                      aria-label="Filter unobserved teachers by track"
                      value={unobservedTrackFilter}
                      onChange={(e) => setUnobservedTrackFilter(e.target.value)}
                      className="rounded-xl border border-[#D4D6E4] bg-white px-2.5 py-1.5"
                    >
                      <option value="">All tracks</option>
                      <option value="English">English Medium</option>
                      <option value="Arabic">Arabic</option>
                      <option value="Somali">Somali</option>
                      <option value="unassigned">Unassigned</option>
                    </select>
                  ) : null}
                  <div className="relative min-w-[230px]">
                    <Search
                      className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#55536B]"
                      strokeWidth={1.75}
                    />
                    <input
                      type="text"
                      value={unobservedQuery}
                      onChange={(e) => setUnobservedQuery(e.target.value)}
                      placeholder="Filter teacher or campus..."
                      className="w-full rounded-xl border border-[#D4D6E4] pl-8 pr-3 py-1.5"
                    />
                  </div>
                </div>
              </div>

              {filteredNotObserved.length === 0 ? (
                <EmptyState
                  title="Every active teacher has been observed"
                  description="No active teachers are missing observations under the current date range and campus filter."
                />
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#EEEDF7] text-[#1B1361]">
                      <tr>
                        <th className="p-3 text-left">Teacher</th>
                        <th className="p-3 text-left">Track</th>
                        <th className="p-3 text-left">Campus unit</th>
                        <th className="p-3 text-left">Section</th>
                        {canObserveForm ? (
                          <th className="no-print p-3 text-right">Follow-up</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E6F0]">
                      {filteredNotObserved.map((t, idx) => (
                        <tr key={`${t.name}-${idx}`} className="hover:bg-[#F6F7FB]">
                          <td className="p-3 font-semibold text-[#18153A]">{t.name}</td>
                          <td className="p-3">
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
                          </td>
                          <td className="p-3 text-[#55536B]">{t.campus || "Unassigned"}</td>
                          <td className="p-3 text-[#55536B]">{t.section || "—"}</td>
                          {canObserveForm ? (
                            <td className="no-print p-3 text-right">
                              <Link
                                href="/observations?tab=rubric"
                                className="inline-flex items-center gap-1 rounded-full border border-[#C9A227] bg-[#FDF8E7] px-3 py-1 font-bold text-[#1B1361] hover:bg-[#FAF0CD]"
                              >
                                <Eye className="h-3 w-3" strokeWidth={1.75} />
                                Observe lesson
                              </Link>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </>
      )}

      {/* Manage Observers Modal (Merge duplicate spellings + Remove unauthorised observer) */}
      {manageOpen && canEdit ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18153A]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setManageOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-2xl space-y-5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E4E6F0] pb-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#1B1361] flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
                  Manage observers
                </h2>
                <p className="text-[#55536B] mt-0.5">
                  Tidy duplicate observer spellings or safely remove an unauthorised observer from the database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                aria-label="Close"
                className="rounded-xl border border-[#E4E6F0] p-1.5 text-[#55536B]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex gap-1.5 rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-1 font-bold">
              <button
                type="button"
                onClick={() => setManageTab("merge")}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 transition-colors ${
                  manageTab === "merge"
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:text-[#1B1361]"
                }`}
              >
                <GitMerge className="h-3.5 w-3.5" strokeWidth={1.75} />
                Merge / Tidy names
              </button>
              <button
                type="button"
                onClick={() => setManageTab("remove")}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 transition-colors ${
                  manageTab === "remove"
                    ? "bg-[#B42318] text-white"
                    : "text-[#55536B] hover:text-[#B42318]"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Remove observer
              </button>
            </div>

            {manageTab === "merge" ? (
              <div className="space-y-4">
                {suggestions.length > 0 ? (
                  <div className="rounded-xl border border-[#F3D9A6] bg-[#FDF9EE] p-4 space-y-2.5">
                    <p className="font-bold text-[#8A5300]">
                      Suggested spelling matches ({suggestions.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {suggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={busyMutation}
                          onClick={() => void mergeSpelling(s.primary, s.candidate)}
                          className="rounded-xl border border-[#EBDDA8] bg-white px-3 py-1.5 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          Merge &ldquo;{s.candidate}&rdquo; → &ldquo;{s.primary}&rdquo;
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] p-3 text-[#24400A] font-medium">
                    No automatic spelling duplicates detected. Use the manual merge below if two names belong to the same observer.
                  </p>
                )}

                <div className="space-y-3 border-t border-[#E4E6F0] pt-4">
                  <p className="font-bold text-[#1B1361]">Manual merge</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 font-semibold">
                      Keep name
                      <select
                        value={manualKeep}
                        onChange={(e) => setManualKeep(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                      >
                        <option value="">Select observer...</option>
                        {observerOptions.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 font-semibold">
                      Duplicate spelling to merge in
                      <select
                        value={manualAlias}
                        onChange={(e) => setManualAlias(e.target.value)}
                        className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                      >
                        <option value="">Select duplicate...</option>
                        {observerOptions
                          .filter((o) => o !== manualKeep)
                          .map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setManageOpen(false)}
                      className="rounded-xl border border-[#D4D6E4] px-4 py-2 font-semibold text-[#55536B]"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={busyMutation || !manualKeep || !manualAlias}
                      onClick={() => void mergeSpelling(manualKeep, manualAlias)}
                      className="rounded-xl bg-[#1B1361] px-4 py-2 font-bold text-white disabled:opacity-50"
                    >
                      {busyMutation ? "Merging..." : "Merge spellings"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-[#374151] leading-relaxed">
                  Select an invalid observer entry to remove from the directory or delete its records from the system.
                </p>

                <label className="block space-y-1 font-semibold">
                  Observer to remove
                  <select
                    value={removeTargetName}
                    onChange={(e) => setRemoveTargetName(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 font-normal"
                  >
                    <option value="">Select an observer...</option>
                    {observerStats.map((o) => (
                      <option key={o.name} value={o.name}>
                        {o.name} ({o.lessons} observation{o.lessons === 1 ? "" : "s"})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setManageOpen(false)}
                    className="rounded-xl border border-[#D4D6E4] px-4 py-2 font-semibold text-[#55536B]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={!removeTargetName}
                    onClick={() => {
                      const picked = observerStats.find((o) => o.name === removeTargetName);
                      if (picked) {
                        setDeleteObsRecords(true);
                        setRemovingObserver(picked);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#B42318] px-4 py-2 font-bold text-white disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Continue to remove...
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Remove Unauthorized Observer Confirmation Dialog */}
      {removingObserver ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#110C40]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setRemovingObserver(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-serif text-lg font-bold text-[#B42318]">
              Remove &ldquo;{removingObserver.name}&rdquo;?
            </h2>
            <p className="leading-relaxed text-[#374151]">
              This observer currently has <strong>{removingObserver.lessons}</strong> recorded lesson observation(s).
            </p>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#F1B7B1] bg-[#FDF6F6] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteObsRecords}
                onChange={(e) => setDeleteObsRecords(e.target.checked)}
                className="mt-0.5 rounded border-[#D4D6E4]"
              />
              <span className="text-[#18153A] leading-relaxed">
                <strong>Also delete all {removingObserver.lessons} observation record(s)</strong> under this name and recalculate totals. (Uncheck to hide only from Observers.)
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRemovingObserver(null)}
                className="rounded-xl border border-[#D4D6E4] bg-white px-4 py-2 font-semibold text-[#55536B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyMutation}
                onClick={() => void confirmRemoveObserver()}
                className="rounded-xl bg-[#B42318] px-4 py-2 font-bold text-white disabled:opacity-50"
              >
                {busyMutation ? "Removing..." : "Remove observer"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
