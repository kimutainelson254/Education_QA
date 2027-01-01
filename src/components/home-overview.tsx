"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Flag,
} from "lucide-react";
import type { HomeOverviewData, OverviewPeriod } from "@/lib/qa/overview";
import { formatDateDMY } from "@/lib/qa/date-format";
import { addDaysIso, dayOfWeekUtc, weekStartFor } from "@/lib/qa/rules";
import {
  EmptyState,
  InfoTip,
  PdfLink,
  SkeletonCard,
  StatusBadge,
} from "./ui/feedback";
import { FadeSection, SpotlightCard } from "./ui/motion-primitives";
import { SchoolClosedBanner } from "./ui/school-closed-banner";
import { TargetProgressBanner } from "./ui/target-progress-banner";
import { TeacherReviewPrompt } from "./teacher-review-prompt";

const HeroTrendAreaChart = dynamic(
  () => import("./ui/charts").then((m) => m.HeroTrendAreaChart),
  { ssr: false, loading: () => <div className="h-36 sm:h-40 rounded-xl bg-white/5 animate-pulse" /> }
);
const CampusSliderChart = dynamic(
  () => import("./ui/charts").then((m) => m.CampusSliderChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);

const PERIODS: Array<{ key: OverviewPeriod; label: string }> = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "term", label: "Last 90 days" },
  { key: "all", label: "Semester" },
];

const DAILY_DRAFT_KEY = "quaso_daily_draft_v1";

/**
 * Semi-circle SVG arc gauge showing semester/period teacher coverage alongside score bands.
 */
function CoverageArcGauge({
  observed,
  active,
}: {
  observed: number;
  active: number;
}) {
  const pct = active > 0 ? Math.min(100, Math.round((observed / active) * 1000) / 10) : 0;
  const arcLen = Math.PI * 86; // r = 86 semi-circle circumference (~270.18)
  const filled = (pct / 100) * arcLen;

  return (
    <div className="relative flex flex-col items-center justify-center pt-1 pb-2">
      <svg
        width="216"
        height="122"
        viewBox="0 0 216 122"
        role="img"
        aria-label={`${pct}% teacher coverage, ${observed} of ${active} teachers observed`}
      >
        <path
          d="M 22 106 A 86 86 0 0 1 194 106"
          fill="none"
          stroke="#ECEEF6"
          strokeWidth="18"
          strokeLinecap="round"
        />
        {pct > 0 ? (
          <path
            d="M 22 106 A 86 86 0 0 1 194 106"
            fill="none"
            stroke="url(#elmCoverageArc)"
            strokeWidth="18"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${arcLen}`}
          />
        ) : null}
        <defs>
          <linearGradient id="elmCoverageArc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8BBD42" />
            <stop offset="65%" stopColor="#C9A227" />
            <stop offset="100%" stopColor="#1B1361" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute bottom-2.5 text-center">
        <p className="font-serif text-2xl sm:text-3xl font-bold text-[#1B1361] tabular-nums leading-none">
          {pct.toFixed(1)}%
        </p>
        <p className="mt-1 text-[11px] font-semibold text-[#55536B] tabular-nums">
          {observed} / {active} teachers covered
        </p>
      </div>
    </div>
  );
}

/**
 * Compact 2-week school calendar strip (Sat–Fri) highlighting today, semester dates and breaks.
 */
function MiniCalendarCard({
  calendarSummary,
  closureStatus,
}: {
  calendarSummary: HomeOverviewData["calendarSummary"];
  closureStatus: HomeOverviewData["closureStatus"];
}) {
  const anchorIso =
    closureStatus.isClosed && calendarSummary.nextTermStart && calendarSummary.nextTermStart > calendarSummary.todayIso
      ? calendarSummary.nextTermStart
      : calendarSummary.todayIso;

  const week1Start = weekStartFor(anchorIso);
  const days = Array.from({ length: 14 }, (_, i) => addDaysIso(week1Start, i));
  const holidaySet = new Set(calendarSummary.holidays);
  const isInBreak = (iso: string) =>
    holidaySet.has(iso) ||
    calendarSummary.holidayRanges.some((r) => r.start && r.end && iso >= r.start && iso <= r.end);

  const monthHeading = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${anchorIso}T00:00:00Z`));

  return (
    <SpotlightCard className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-base font-bold text-[#1B1361] flex items-center gap-1.5">
          <CalendarDays className="h-4 w-4 text-[#C9A227]" strokeWidth={1.75} aria-hidden="true" />
          Calendar · {monthHeading}
        </h2>
        <span className="text-[11px] font-bold text-[#4D7C0F]">
          {closureStatus.reopensOn
            ? `Opens ${formatDateDMY(closureStatus.reopensOn)}`
            : calendarSummary.activeTermLabel || "Active term"}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
        {["Sa", "Su", "Mo", "Tu", "We", "Th", "Fr"].map((wd) => (
          <div key={wd} className="font-bold text-[#55536B] pb-1">
            {wd}
          </div>
        ))}
        {days.map((iso) => {
          const dow = dayOfWeekUtc(iso);
          const isWknd = dow === 4 || dow === 5;
          const isToday = iso === calendarSummary.todayIso;
          const isOpenDay = iso === closureStatus.reopensOn;
          const isHoliday = isInBreak(iso);
          const dayNum = Number(iso.slice(8, 10));

          return (
            <div
              key={iso}
              title={formatDateDMY(iso)}
              className={`rounded-lg py-1.5 text-[11px] font-semibold tabular-nums ${
                isOpenDay
                  ? "bg-[#1B1361] text-white font-bold"
                  : isToday
                    ? "border-2 border-[#C9A227] bg-[#FDF8E7] text-[#1B1361] font-bold"
                    : isHoliday
                      ? "bg-[#FDECEA] text-[#B42318]"
                      : isWknd
                        ? "bg-[#F4F5FA] text-[#8E8BA6]"
                        : "bg-[#FAFBFD] text-[#18153A]"
              }`}
            >
              {dayNum}
            </div>
          );
        })}
      </div>

      {calendarSummary.activeTermStart && calendarSummary.activeTermEnd ? (
        <p className="text-[11px] text-[#55536B] pt-1 border-t border-[#F0F1F7] tabular-nums">
          {calendarSummary.activeTermLabel}: {formatDateDMY(calendarSummary.activeTermStart)} –{" "}
          {formatDateDMY(calendarSummary.activeTermEnd)}
        </p>
      ) : null}
    </SpotlightCard>
  );
}

export function HomeOverview({
  userName,
  data,
  canReports = true,
  canObserve = true,
  canLessonForm = true,
  canActions = true,
  canTeachers = true,
  isAnalyst = false,
  isCampusLeader = false,
  isHod = false,
  userRole = "QUASO",
  greeting = "Good morning",
}: {
  userName: string;
  data: HomeOverviewData;
  canReports?: boolean;
  canObserve?: boolean;
  canLessonForm?: boolean;
  canActions?: boolean;
  canTeachers?: boolean;
  isAnalyst?: boolean;
  isCampusLeader?: boolean;
  isHod?: boolean;
  userRole?: string;
  greeting?: string;
}) {
  const router = useRouter();
  const [trendMetric, setTrendMetric] = useState<"avgPct" | "lessons">("avgPct");
  const [campusMetric, setCampusMetric] = useState<"avgPct" | "lessons">("avgPct");
  const [draftCampus, setDraftCampus] = useState<string | null>(null);
  const [obsGroupFilter, setObsGroupFilter] = useState<string>("All");
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [liveGreeting, setLiveGreeting] = useState(greeting);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        const hourStr = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Africa/Nairobi",
          hour: "numeric",
          hour12: false,
        }).format(new Date());
        const hr = Number(hourStr);
        if (Number.isFinite(hr)) {
          setLiveGreeting(
            hr >= 5 && hr < 12 ? "Good morning" : hr >= 12 && hr < 17 ? "Good afternoon" : "Good evening"
          );
        }
      } catch {
        // keep server-rendered EAT greeting
      }
      try {
        const raw = localStorage.getItem(DAILY_DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { campus?: string; generalNotes?: string; nonObsNotes?: string };
          if (parsed.campus || parsed.generalNotes || parsed.nonObsNotes) {
            setDraftCampus(parsed.campus || "Saved on this device");
          }
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const lessonsDelta =
    !data.fromDate || data.period === "all"
      ? `${data.kpi.teachersObserved} of ${data.kpi.teachersActive} ${data.kpi.observedTrackLabel ? `${data.kpi.observedTrackLabel} ` : ""}teachers observed${data.kpi.unassignedTeachersCount > 0 ? ` (${data.kpi.unassignedTeachersCount} untagged)` : ""}`
      : (() => {
          const diff = data.kpi.lessons - data.kpi.lessonsPrev;
          return `${diff >= 0 ? "+" : ""}${diff} vs ${data.prevLabel || "previous period"}`;
        })();

  const avgDelta =
    data.kpi.avgScore !== null && data.kpi.avgScorePrev !== null
      ? `${data.kpi.avgScore - data.kpi.avgScorePrev >= 0 ? "+" : ""}${(
          data.kpi.avgScore - data.kpi.avgScorePrev
        ).toFixed(1)} pts vs ${data.prevLabel || "previous"}`
      : data.kpi.lessons === 0 && data.closureStatus.isClosed
        ? "School break"
        : data.scope === "all"
          ? "All campuses combined"
          : "Your observations";

  const greenRate =
    data.kpi.lessons > 0 ? Math.round((data.kpi.band.green / data.kpi.lessons) * 1000) / 10 : 0;

  const availableGroups = [
    "All",
    ...Array.from(new Set(data.recentObservations.map((o) => o.observerGroup))).filter(Boolean),
  ];
  const filteredRecent =
    obsGroupFilter === "All"
      ? data.recentObservations
      : data.recentObservations.filter((o) => o.observerGroup === obsGroupFilter);
  const visibleRecent = showAllRecent ? filteredRecent : filteredRecent.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header & period selector */}
      <FadeSection className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1B1361] tracking-tight">
            {liveGreeting}, {userName.split(" ")[0]}
          </h1>
          <p className="text-sm text-[#55536B] mt-0.5">
            {data.scope === "all"
              ? `Department quality overview · ${data.periodLabel}`
              : data.scope === "campus" && data.campusScopeLabel
                ? `${data.campusScopeLabel} overview · ${data.periodLabel}`
                : `Your teaching & campus quality overview · ${data.periodLabel}`}
            {data.fromDate && data.toDate && data.period === "all"
              ? ` · ${formatDateDMY(data.fromDate)} – ${formatDateDMY(data.toDate)}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm">
          {PERIODS.map((p) => {
            const active = data.period === p.key;
            const label = p.key === "all" ? data.term.shortLabel : p.label;
            const href = `/?period=${p.key}&term=${encodeURIComponent(data.term.selectedId)}`;
            return (
              <Link
                key={p.key}
                href={href}
                className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:bg-[#EEEDF7] hover:text-[#1B1361]"
                }`}
              >
                {label}
              </Link>
            );
          })}
          {data.term.options.length > 1 ? (
            <select
              aria-label="Select academic term or year"
              value={data.term.selectedId}
              onChange={(e) => {
                router.push(`/?period=all&term=${encodeURIComponent(e.target.value)}`);
              }}
              className="rounded-xl border border-[#D4D6E4] bg-[#FAFBFD] px-2.5 py-1.5 text-xs font-semibold text-[#1B1361]"
            >
              {data.term.options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}{opt.isCurrent ? " · Current" : ""}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </FadeSection>

      {/* School closure notice banner (outside semester dates / registered break) */}
      <SchoolClosedBanner
        status={data.closureStatus}
        userRole={userRole}
        isHod={isHod}
      />

      {/* Academic year semester comparison strip when viewing full term/year */}
      {data.period === "all" &&
      data.semesterComparison &&
      data.semesterComparison.semesters.length >= 2 ? (
        <SpotlightCard className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-serif text-sm font-bold text-[#1B1361]">
              Academic year {data.semesterComparison.yearLabel} breakdown
            </h2>
            <Link
              href={`/?period=all&term=${encodeURIComponent(
                `year:${data.semesterComparison.semesters[0]?.id.split(":")[0] || ""}`
              )}`}
              className="text-xs font-semibold text-[#1B1361] hover:underline"
            >
              Compare full year
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.semesterComparison.semesters.map((sem) => {
              const selected = data.term.selectedId === sem.id;
              return (
                <Link
                  key={sem.id}
                  href={`/?period=all&term=${encodeURIComponent(sem.id)}`}
                  className={`rounded-xl border p-3 text-xs transition-colors ${
                    selected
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
                      Avg: <strong className="text-[#1B1361]">{sem.avgPct !== null ? `${sem.avgPct}%` : "0%"}</strong>
                    </span>
                    <span className="text-[#55536B]">
                      Teachers: <strong>{sem.teachersObserved}</strong>
                    </span>
                    {sem.redFlags > 0 ? (
                      <span className="text-[#B42318] font-semibold">
                        {sem.redFlags} red
                      </span>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        </SpotlightCard>
      ) : null}

      {/* Initial onboarding / 5-week campus teacher review reminder */}
      {isCampusLeader ? <TeacherReviewPrompt enabled /> : null}

      {/* Bento Hero Grid: Navy Hero Trend Card + 4 White Metric Tiles | Right Coverage & Quality Arc Gauge */}
      <div className="grid gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Dark Navy Hero Card with Weekly Trend Inside */}
          <div className="rounded-2xl bg-gradient-to-br from-[#1E166E] to-[#130D4A] p-5 sm:p-6 text-white shadow-[0_14px_30px_rgba(27,19,97,0.16)] flex-1 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#C9C4EE]">
                  <span>
                    {data.scope === "all"
                      ? "Department average observation score"
                      : data.scope === "campus"
                        ? "Campus average observation score"
                        : "Your average observation score"}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
                  <span className="font-serif text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
                    {data.kpi.avgScore !== null ? `${data.kpi.avgScore.toFixed(1)}%` : "0.0%"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#8BBD42]/35 bg-[#8BBD42]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#BCEF77]">
                    {data.kpi.avgScorePrev !== null && data.kpi.avgScore !== null ? (
                      data.kpi.avgScore >= data.kpi.avgScorePrev ? (
                        <ArrowUpRight className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3 text-[#FCA5A5]" strokeWidth={2.2} aria-hidden="true" />
                      )
                    ) : null}
                    {avgDelta}
                  </span>
                  {data.period === "week" && data.kpi.lessons === 0 ? (
                    <Link
                      href={`/?period=all&term=${encodeURIComponent(data.term.selectedId)}`}
                      className="rounded-full border border-[#C9A227]/50 bg-[#C9A227]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#F6E4A7] hover:bg-[#C9A227]/25"
                    >
                      View {data.term.shortLabel}
                    </Link>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-right">
                <div>
                  <p className="text-[11px] text-[#B9B4E2]">Lessons</p>
                  <p className="text-base sm:text-lg font-bold tabular-nums">{data.kpi.lessons}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#B9B4E2]">Teachers</p>
                  <p className="text-base sm:text-lg font-bold tabular-nums">
                    {data.kpi.teachersObserved} / {data.kpi.teachersActive}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#B9B4E2]">Green rate</p>
                  <p className="text-base sm:text-lg font-bold tabular-nums">{greenRate}%</p>
                </div>
                <div className="inline-flex rounded-xl border border-white/15 bg-white/10 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTrendMetric("avgPct")}
                    className={`rounded-lg px-2.5 py-1 transition-colors ${
                      trendMetric === "avgPct"
                        ? "bg-[#C9A227] text-[#1B1361] font-bold"
                        : "text-[#D7D4F2] hover:text-white"
                    }`}
                  >
                    Score %
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMetric("lessons")}
                    className={`rounded-lg px-2.5 py-1 transition-colors ${
                      trendMetric === "lessons"
                        ? "bg-[#C9A227] text-[#1B1361] font-bold"
                        : "text-[#D7D4F2] hover:text-white"
                    }`}
                  >
                    Lessons
                  </button>
                </div>
              </div>
            </div>

            {data.weeklyTrend.length > 0 ? (
              <HeroTrendAreaChart data={data.weeklyTrend} metric={trendMetric} />
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-8 text-center text-xs text-[#D7D4F2]">
                No weekly observation trend points yet for {data.term.shortLabel}.
              </div>
            )}
          </div>

          {/* 4 Crisp White Stat Tiles Directly Underneath */}
          <div className={`grid gap-3 sm:grid-cols-2 ${canActions ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
            <Link
              href={canObserve ? "/observations" : "/people/observers"}
              className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm hover:border-[#1B1361]/40 focus-visible:outline-2 focus-visible:outline-[#C9A227] transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#55536B]">
                <span>Lessons observed</span>
                <Eye className="h-4 w-4 text-[#1B1361]" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.kpi.lessons}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#55536B] truncate">{lessonsDelta}</p>
            </Link>

            <Link
              href={canObserve ? "/observations?band=green" : "/people/observers?tab=charts"}
              className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm hover:border-[#8BBD42] focus-visible:outline-2 focus-visible:outline-[#C9A227] transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#55536B]">
                <span>Green band (&ge;85%)</span>
                <CheckCircle2 className="h-4 w-4 text-[#4D7C0F]" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.kpi.band.green}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#15803D]">
                {greenRate}% of rated lessons
              </p>
            </Link>

            <Link
              href={canObserve ? "/observations?band=red" : "/people/observers?tab=charts"}
              className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm hover:border-[#B42318]/40 focus-visible:outline-2 focus-visible:outline-[#C9A227] transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#55536B]">
                <span>Red flags (&lt;50%)</span>
                <Flag className="h-4 w-4 text-[#C9A227]" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                {data.kpi.redFlags}
              </p>
              <p className={`mt-1 text-[11px] font-semibold ${data.kpi.redFlags > 0 ? "text-[#B42318]" : "text-[#15803D]"}`}>
                {data.kpi.redFlags > 0 ? "Urgent support needed" : "No red flags"}
              </p>
            </Link>

            {canActions ? (
              <Link
                href="/actions"
                className="rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm hover:border-[#1B1361]/40 focus-visible:outline-2 focus-visible:outline-[#C9A227] transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#55536B]">
                  <span>Open action items</span>
                  <ClipboardCheck className="h-4 w-4 text-[#B42318]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <p className="mt-2 font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
                  {data.kpi.openActions}
                </p>
                <p className={`mt-1 text-[11px] font-semibold ${data.kpi.overdueActions > 0 ? "text-[#B42318]" : "text-[#15803D]"}`}>
                  {data.kpi.overdueActions > 0
                    ? `${data.kpi.overdueActions} overdue (>14 days)`
                    : "All items on track"}
                </p>
              </Link>
            ) : null}
          </div>
        </div>

        {/* Right Panel: Coverage Arc Gauge & Quality Bands */}
        <SpotlightCard className="lg:col-span-4 p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Coverage &amp; Quality Bands
              </h2>
              <InfoTip text="Green: 85% and above · Developing: 50%–84% · Red Flag: below 50%. Gauge tracks observed vs active teachers." />
            </div>
            <Link
              href={canObserve ? "/observations" : "/people/observers"}
              className="text-xs font-semibold text-[#1B1361] hover:underline whitespace-nowrap"
            >
              Details &rsaquo;
            </Link>
          </div>

          <CoverageArcGauge
            observed={data.kpi.teachersObserved}
            active={data.kpi.teachersActive}
          />

          <div className="space-y-2 text-xs">
            {[
              { label: "Green (>=85%)", count: data.kpi.band.green, dot: "bg-[#8BBD42]" },
              { label: "Developing (50–84%)", count: data.kpi.band.amber, dot: "bg-[#C9A227]" },
              { label: "Red Flag (<50%)", count: data.kpi.band.red, dot: "bg-[#C44536]" },
            ].map((band) => (
              <div
                key={band.label}
                className="flex items-center justify-between rounded-xl border border-[#ECECF4] bg-[#FAFBFD] px-3.5 py-2.5"
              >
                <span className="flex items-center gap-2 font-semibold text-[#18153A]">
                  <span className={`h-2.5 w-2.5 rounded-full ${band.dot}`} aria-hidden="true" />
                  {band.label}
                </span>
                <span className="font-bold text-[#1B1361] tabular-nums">
                  {band.count} lessons
                </span>
              </div>
            ))}
          </div>
        </SpotlightCard>
      </div>

      {/* Main Lower Bento Grid: Left 2/3 Analytics & Observations | Right 1/3 Focus & Calendar Rail */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Campus Performance Comparison Slider */}
          <SpotlightCard className="p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center">
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Campus performance comparison
                </h2>
                <InfoTip text="Shows every campus unit with horizontal Red, Amber and Green bars matching the Quality Bands. New Hargeisa is split into its 3 units and Badacas into Boys & Girls Secondary." />
              </div>
              <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setCampusMetric("avgPct")}
                  className={`rounded-lg px-3 py-1 transition-colors ${
                    campusMetric === "avgPct"
                      ? "bg-[#1B1361] text-white"
                      : "text-[#55536B] hover:text-[#1B1361]"
                  }`}
                >
                  Avg Score %
                </button>
                <button
                  type="button"
                  onClick={() => setCampusMetric("lessons")}
                  className={`rounded-lg px-3 py-1 transition-colors ${
                    campusMetric === "lessons"
                      ? "bg-[#1B1361] text-white"
                      : "text-[#55536B] hover:text-[#1B1361]"
                  }`}
                >
                  Lessons Count
                </button>
              </div>
            </div>

            {data.campusPerformance.length > 0 ? (
              <CampusSliderChart data={data.campusPerformance} metric={campusMetric} />
            ) : (
              <div className="rounded-xl border border-dashed border-[#D3D5E4] bg-[#FAFBFD] px-4 py-8 text-center space-y-2">
                <p className="text-xs font-semibold text-[#18153A]">
                  No campus observations in {data.periodLabel.toLowerCase()}.
                </p>
                <Link
                  href={`/?period=all&term=${encodeURIComponent(data.term.selectedId)}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#1B1361] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                >
                  View {data.term.shortLabel}
                </Link>
              </div>
            )}
          </SpotlightCard>

          {/* Latest Observations Feed */}
          <SpotlightCard className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Latest observations
                </h2>
                <p className="text-xs text-[#55536B]">
                  {data.periodLabel} · Synced from Lesson Observation rubrics
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {availableGroups.map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => {
                      setObsGroupFilter(grp);
                      setShowAllRecent(false);
                    }}
                    className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                      obsGroupFilter === grp
                        ? "bg-[#1B1361] text-white"
                        : "border border-[#D4D6E4] bg-white text-[#55536B] hover:bg-[#EEEDF7]"
                    }`}
                  >
                    {grp}
                  </button>
                ))}
              </div>
            </div>

            {visibleRecent.length === 0 ? (
              <EmptyState
                title={`No observations in ${data.periodLabel.toLowerCase()}`}
                description={
                  data.period === "week"
                    ? "Switch to This month or your active Semester above to review earlier observations."
                    : "Adjust the filter chips above or select a wider reporting period."
                }
                actionLabel={
                  data.period === "week"
                    ? `View ${data.term.shortLabel}`
                    : canLessonForm
                      ? "Observe lesson"
                      : undefined
                }
                actionHref={
                  data.period === "week"
                    ? `/?period=all&term=${encodeURIComponent(data.term.selectedId)}`
                    : canLessonForm
                      ? "/observations?tab=rubric"
                      : undefined
                }
              />
            ) : (
              <div className="space-y-3">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E4E6F0] text-[#55536B]">
                        <th className="py-2.5 pr-3 text-left font-semibold">Date</th>
                        <th className="py-2.5 pr-3 text-left font-semibold">Teacher</th>
                        <th className="py-2.5 pr-3 text-left font-semibold">Campus</th>
                        <th className="py-2.5 pr-3 text-left font-semibold">Observer</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Score</th>
                        <th className="py-2.5 text-right font-semibold">Rubric PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F1F7]">
                      {visibleRecent.map((o) => (
                        <tr key={o.id} className="hover:bg-[#F6F7FB]/70">
                          <td className="py-2.5 pr-3 tabular-nums text-[#55536B] whitespace-nowrap">
                            {formatDateDMY(o.observedDate)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-[#18153A]">{o.teacherName}</td>
                          <td className="py-2.5 pr-3 text-[#55536B]">{o.campus}</td>
                          <td className="py-2.5 pr-3 text-[#55536B]">{o.observerName}</td>
                          <td className="py-2.5 pr-3 text-right">
                            <StatusBadge
                              label={`${o.percentage}%`}
                              tone={
                                o.percentage >= 85 ? "green" : o.percentage < 50 ? "red" : "amber"
                              }
                            />
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {o.rubricPdfUrl ? (
                              <PdfLink href={o.rubricPdfUrl} label="PDF" />
                            ) : (
                              <span className="text-[#55536B]">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredRecent.length > 6 ? (
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAllRecent((v) => !v)}
                      className="rounded-full border border-[#D4D6E4] bg-white px-3.5 py-1.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      {showAllRecent
                        ? "Show fewer"
                        : `Show more (${filteredRecent.length - 6} more)`}
                    </button>
                    {canObserve ? (
                      <Link
                        href="/observations"
                        className="font-semibold text-[#1B1361] hover:underline inline-flex items-center gap-1"
                      >
                        Explore all observations <ArrowRight className="h-3 w-3" strokeWidth={2} />
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </SpotlightCard>
        </div>

        {/* Right Focus & Planning Rail */}
        <div className="lg:col-span-4 space-y-5">
          {canLessonForm ? (
            <TargetProgressBanner
              lessonsToday={data.myWork.lessonsToday}
              dailyTargetToday={data.myWork.dailyTargetToday}
              perDayTarget={data.myWork.perDayTarget}
              lessonsThisWeek={data.myWork.lessonsThisWeek}
              weeklyTarget={data.myWork.lessonTarget}
              schoolDaysInWeek={data.myWork.schoolDaysInWeek}
              holidaysInWeek={data.myWork.holidaysInWeek}
              isSchoolDayToday={data.myWork.isSchoolDayToday}
              observationsPausedToday={data.myWork.observationsPausedToday}
              pauseReason={data.myWork.pauseReason}
              weekStart={data.myWork.weekStart}
              weekEnd={data.myWork.weekEnd}
              actionHref="/observations?tab=rubric"
              actionLabel="New observation"
              compact
            />
          ) : null}

          {canReports ? (
            <SpotlightCard className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Your reports &amp; drafts
                </h2>
                <span className="text-[11px] font-semibold text-[#55536B]">
                  {data.myWork.lessonsThisWeek} / {data.myWork.lessonTarget} wk
                </span>
              </div>
              <div className="space-y-2 text-xs">
                <Link
                  href="/reports/daily"
                  className="flex items-center justify-between rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2.5 hover:border-[#1B1361]/40"
                >
                  <span className="font-semibold text-[#18153A]">Daily visit report</span>
                  <span className="font-bold text-[#1B1361]">
                    {draftCampus
                      ? `Draft (${draftCampus})`
                      : data.closureStatus.isClosed
                        ? "Paused"
                        : `${data.myWork.dailyDays}/${data.myWork.schoolDays} days`}
                  </span>
                </Link>
                <Link
                  href="/reports/weekly"
                  className="flex items-center justify-between rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2.5 hover:border-[#1B1361]/40"
                >
                  <span className="font-semibold text-[#18153A]">Weekly report</span>
                  <StatusBadge
                    label={
                      data.myWork.weeklyFiled
                        ? "Submitted"
                        : data.closureStatus.isClosed || data.myWork.schoolDaysInWeek === 0
                          ? "Paused"
                          : "Due Thu 1:30 PM"
                    }
                    tone={data.myWork.weeklyFiled ? "green" : "amber"}
                  />
                </Link>
                <Link
                  href="/reports/monthly"
                  className="flex items-center justify-between rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2.5 hover:border-[#1B1361]/40"
                >
                  <span className="font-semibold text-[#18153A]">Monthly report</span>
                  <StatusBadge
                    label={
                      data.myWork.monthlyFiled
                        ? "Submitted"
                        : data.closureStatus.isClosed
                          ? "Paused"
                          : "Due 1st, 2:00 PM"
                    }
                    tone={data.myWork.monthlyFiled ? "green" : "navy"}
                  />
                </Link>
              </div>
            </SpotlightCard>
          ) : isAnalyst ? (
            <SpotlightCard className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Your Data Analyst uploads
                </h2>
                <Link href="/department/analyst" className="text-xs font-semibold text-[#1B1361] hover:underline">
                  Open
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2.5">
                  <span className="font-semibold text-[#18153A]">Weekly upload</span>
                  <StatusBadge
                    label={
                      data.myWork.analystWeeklyUploaded
                        ? "Uploaded"
                        : data.closureStatus.isClosed || data.myWork.schoolDaysInWeek === 0
                          ? "Paused"
                          : "Due Thu 1:30 PM"
                    }
                    tone={data.myWork.analystWeeklyUploaded ? "green" : "amber"}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] px-3 py-2.5">
                  <span className="font-semibold text-[#18153A]">Monthly upload</span>
                  <StatusBadge
                    label={
                      data.myWork.analystMonthlyUploaded
                        ? "Uploaded"
                        : data.closureStatus.isClosed
                          ? "Paused"
                          : "Due 1st, 2:00 PM"
                    }
                    tone={data.myWork.analystMonthlyUploaded ? "green" : "navy"}
                  />
                </div>
              </div>
            </SpotlightCard>
          ) : null}

          <MiniCalendarCard
            calendarSummary={data.calendarSummary}
            closureStatus={data.closureStatus}
          />

          <SpotlightCard className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Observers vs target
              </h2>
              <Link
                href={canObserve ? "/observations" : "/people/observers"}
                className="text-xs font-semibold text-[#1B1361] hover:underline"
              >
                View all
              </Link>
            </div>
            {data.observerProgress.length === 0 ? (
              <p className="text-xs text-[#55536B] py-4 text-center">No observations in this period.</p>
            ) : (
              <div className="space-y-3">
                {data.observerProgress.slice(0, 5).map((obs) => (
                  <div key={obs.observer} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#18153A] truncate">{obs.observer}</span>
                      <span className="tabular-nums text-[#55536B] shrink-0">
                        <strong className="text-[#1B1361]">{obs.lessons}</strong> / {obs.target}
                        {obs.avgPct !== null ? ` · ${obs.avgPct}%` : ""}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EEEDF7] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#1B1361] to-[#C9A227]"
                        style={{ width: `${obs.attainmentPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SpotlightCard>

          <SpotlightCard className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <h2 className="font-serif text-base font-bold text-[#1B1361]">
                  Teacher watch list
                </h2>
                <InfoTip text="Teachers averaging below 65% across three consecutive school weeks appear here for targeted coaching." />
              </div>
              <StatusBadge
                label={`${data.watchList.length} flagged`}
                tone={data.watchList.length > 0 ? "amber" : "green"}
              />
            </div>
            {data.watchList.length === 0 ? (
              <div className="rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] p-3.5 flex items-center gap-2.5 text-xs font-medium text-[#24400A]">
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>No teachers currently below 65% across three consecutive weeks.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {data.watchList.map((t) => {
                  const targetHref = canObserve
                    ? `/observations?q=${encodeURIComponent(t.teacherName)}`
                    : canTeachers
                      ? "/people/teachers"
                      : null;
                  const body = (
                    <>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#18153A] truncate">{t.teacherName}</p>
                        <p className="text-[11px] text-[#55536B] truncate">
                          {t.campus} · {t.observationsCount} obs
                        </p>
                      </div>
                      <StatusBadge label={`${t.averagePct}%`} tone="amber" />
                    </>
                  );
                  return targetHref ? (
                    <Link
                      key={t.teacherName}
                      href={targetHref}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#F3D9A6] bg-[#FDF9EE] px-3 py-2 text-xs hover:border-[#C9A227] transition-colors"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div
                      key={t.teacherName}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#F3D9A6] bg-[#FDF9EE] px-3 py-2 text-xs"
                    >
                      {body}
                    </div>
                  );
                })}
              </div>
            )}
          </SpotlightCard>

          {canActions ? (
            <SpotlightCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <h2 className="font-serif text-base font-bold text-[#1B1361]">
                    Urgent action items
                  </h2>
                  <InfoTip text="Items open more than 14 days escalate automatically to the Head of QA." />
                </div>
                <Link
                  href="/actions"
                  className="text-xs font-semibold text-[#1B1361] hover:underline"
                >
                  Manage
                </Link>
              </div>
              {data.urgentActions.length === 0 ? (
                <p className="text-xs text-[#55536B] py-4 text-center">No open actions remaining.</p>
              ) : (
                <div className="space-y-2">
                  {data.urgentActions.map((a) => (
                    <Link
                      key={a.id}
                      href="/actions"
                      className="block rounded-xl border border-[#E4E6F0] p-3 text-xs hover:border-[#1B1361] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#18153A] truncate">{a.issueTitle}</span>
                        {a.overdue ? (
                          <StatusBadge label={`${a.ageDays}d overdue`} tone="red" />
                        ) : (
                          <StatusBadge label="Open" tone="navy" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#55536B] truncate mt-1">
                        {a.campus} · Owner: {a.owner}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </SpotlightCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
