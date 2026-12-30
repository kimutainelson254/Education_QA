"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Flag,
} from "lucide-react";
import type { HomeOverviewData, OverviewPeriod } from "@/lib/qa/overview";
import { formatDateDMY } from "@/lib/qa/date-format";
import {
  EmptyState,
  InfoTip,
  KpiSparkCard,
  PdfLink,
  SkeletonCard,
  StatusBadge,
} from "./ui/feedback";
import { FadeSection, SpotlightCard } from "./ui/motion-primitives";
import { SchoolClosedBanner } from "./ui/school-closed-banner";
import { TargetProgressBanner } from "./ui/target-progress-banner";
import { TeacherReviewPrompt } from "./teacher-review-prompt";

const ScoreTrendAreaChart = dynamic(
  () => import("./ui/charts").then((m) => m.ScoreTrendAreaChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);
const ScoreBandsDonutChart = dynamic(
  () => import("./ui/charts").then((m) => m.ScoreBandsDonutChart),
  { ssr: false, loading: () => <SkeletonCard rows={3} /> }
);
const CampusBarChart = dynamic(
  () => import("./ui/charts").then((m) => m.CampusBarChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);

const PERIODS: Array<{ key: OverviewPeriod; label: string }> = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "term", label: "Last 90 days" },
  { key: "all", label: "All semester" },
];

const DAILY_DRAFT_KEY = "quaso_daily_draft_v1";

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

  const lessonsDelta = !data.fromDate || data.period === "all"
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
      : data.scope === "all"
        ? "All campuses combined"
        : "Your observations";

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
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm">
          {PERIODS.map((p) => {
            const active = data.period === p.key;
            const label = p.key === "all" ? data.term.shortLabel : p.label;
            const href =
              p.key === "all"
                ? `/?period=all&term=${encodeURIComponent(data.term.selectedId)}`
                : `/?period=${p.key}&term=${encodeURIComponent(data.term.selectedId)}`;
            return (
              <Link
                key={p.key}
                href={href}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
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

      {/* Row 1: Hero KPI Cards */}
      <div className={`grid gap-4 sm:grid-cols-2 ${canActions ? "xl:grid-cols-4" : "lg:grid-cols-3"}`}>
        <KpiSparkCard
          variant="hero"
          label="Lessons observed"
          value={data.kpi.lessons}
          deltaLabel={lessonsDelta}
          deltaPositive={data.fromDate ? data.kpi.lessons >= data.kpi.lessonsPrev : true}
          icon={Eye}
          sparkValues={data.kpi.lessonsSpark}
          href={canObserve ? "/observations" : "/people/observers"}
        />
        <KpiSparkCard
          accentColor="#8BBD42"
          label="Average observation score"
          value={data.kpi.avgScore ?? 0}
          decimals={1}
          suffix="%"
          deltaLabel={avgDelta}
          deltaPositive={
            data.kpi.avgScorePrev !== null && data.kpi.avgScore !== null
              ? data.kpi.avgScore >= data.kpi.avgScorePrev
              : undefined
          }
          icon={Award}
          sparkValues={data.kpi.scoreSpark}
          href={canObserve ? "/observations" : "/people/observers"}
        />
        <KpiSparkCard
          accentColor="#C9A227"
          label="Red flags (<50%)"
          value={data.kpi.redFlags}
          deltaLabel={
            data.fromDate
              ? `${data.kpi.redFlags - data.kpi.redFlagsPrev >= 0 ? "+" : ""}${
                  data.kpi.redFlags - data.kpi.redFlagsPrev
                } vs previous`
              : "Lessons requiring urgent support"
          }
          deltaPositive={
            data.fromDate ? data.kpi.redFlags <= data.kpi.redFlagsPrev : data.kpi.redFlags === 0
          }
          icon={Flag}
          sparkValues={data.kpi.redSpark}
          href={canObserve ? "/observations?band=red" : "/people/observers?tab=charts"}
        />
        {canActions ? (
          <KpiSparkCard
            accentColor="#B42318"
            label="Open action items"
            value={data.kpi.openActions}
            deltaLabel={
              data.kpi.overdueActions > 0
                ? `${data.kpi.overdueActions} overdue (>14 days)`
                : "All items on track"
            }
            deltaPositive={data.kpi.overdueActions === 0}
            icon={ClipboardCheck}
            sparkValues={[
              data.kpi.openActions + 4,
              data.kpi.openActions + 2,
              data.kpi.openActions + 3,
              data.kpi.openActions,
            ]}
            href="/actions"
          />
        ) : null}
      </div>

      {/* Row 2: Daily & Weekly Observation Target Progress (for active observers including Headteachers & QUASO) */}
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
          weekStart={data.myWork.weekStart}
          weekEnd={data.myWork.weekEnd}
          actionHref="/observations?tab=rubric"
          actionLabel="New observation"
        />
      ) : null}

      {/* Row 2b: Role-tailored Reports / Analyst Uploads (hidden for Education Manager & Campus Leaders) */}
      {canReports ? (
        <SpotlightCard className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Your reports &amp; drafts
              </h2>
              <InfoTip text="Track daily visits this week, resume an unsaved daily draft on this device, and check weekly and monthly deadlines." />
            </div>
            <span className="text-xs text-[#55536B]">
              Week {formatDateDMY(data.myWork.weekStart)} to {formatDateDMY(data.myWork.weekEnd)} · {data.myWork.lessonsThisWeek} /{" "}
              {data.myWork.lessonTarget} lessons this week
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                draftCampus
                  ? "border-[#EBDDA8] bg-[#FBF5E1]"
                  : "border-[#E4E6F0] bg-[#FAFBFD]"
              }`}
            >
              <div>
                <p className={`font-bold ${draftCampus ? "text-[#7A5F0A]" : "text-[#1B1361]"}`}>
                  Daily visit report
                </p>
                <p className="mt-0.5 font-semibold text-[#18153A]">
                  {draftCampus
                    ? `Draft saved (${draftCampus})`
                    : data.closureStatus.isClosed
                      ? "Schools closed · No report due today"
                      : `${data.myWork.dailyDays} / ${data.myWork.schoolDays} days filed`}
                </p>
                <p className="mt-1 text-[11px] text-[#55536B]">
                  {data.closureStatus.isClosed
                    ? "Daily deadline paused while schools are closed"
                    : "Deadline: 8:30 PM EAT (school days)"}
                </p>
              </div>
              <Link
                href="/reports/daily"
                className="self-start inline-flex items-center gap-1 rounded-full bg-[#1B1361] px-3 py-1 font-bold text-white hover:opacity-95"
              >
                {draftCampus ? "Resume draft" : "File daily"}{" "}
                <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>

            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <p className="font-bold text-[#55536B]">
                  Weekly report ({formatDateDMY(data.myWork.weekStart)})
                </p>
                <div className="mt-1">
                  <StatusBadge
                    label={
                      data.myWork.weeklyFiled
                        ? "Submitted"
                        : data.closureStatus.isClosed || data.myWork.schoolDaysInWeek === 0
                          ? "Paused · Schools closed"
                          : "Due Thu 1:30 PM EAT"
                    }
                    tone={data.myWork.weeklyFiled ? "green" : "amber"}
                  />
                </div>
              </div>
              <Link
                href="/reports/weekly"
                className="self-start inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-3 py-1 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                Open <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>

            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <p className="font-bold text-[#55536B]">Monthly report ({data.myWork.month})</p>
                <div className="mt-1">
                  <StatusBadge
                    label={
                      data.myWork.monthlyFiled
                        ? "Submitted"
                        : data.closureStatus.isClosed
                          ? "Paused · Schools closed"
                          : "Due 1st, 2:00 PM EAT"
                    }
                    tone={data.myWork.monthlyFiled ? "green" : "navy"}
                  />
                </div>
              </div>
              <Link
                href="/reports/monthly"
                className="self-start inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-3 py-1 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                Open <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>
          </div>
        </SpotlightCard>
      ) : isAnalyst ? (
        <SpotlightCard className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Your Data Analyst uploads
              </h2>
              <InfoTip text="Track your Weekly and Monthly Data Analyst PDF submissions for this period." />
            </div>
            <span className="text-xs text-[#55536B]">
              Week {formatDateDMY(data.myWork.weekStart)} to {formatDateDMY(data.myWork.weekEnd)}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <p className="font-bold text-[#55536B]">
                  Weekly upload ({formatDateDMY(data.myWork.weekStart)})
                </p>
                <div className="mt-1">
                  <StatusBadge
                    label={
                      data.myWork.analystWeeklyUploaded
                        ? "Uploaded"
                        : data.closureStatus.isClosed || data.myWork.schoolDaysInWeek === 0
                          ? "Paused · Schools closed"
                          : "Due Thu 1:30 PM EAT"
                    }
                    tone={data.myWork.analystWeeklyUploaded ? "green" : "amber"}
                  />
                </div>
              </div>
              <Link
                href="/department/analyst"
                className="self-start inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-3 py-1 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                Open Data Analyst <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>

            <div className="rounded-xl border border-[#E4E6F0] bg-[#FAFBFD] p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <p className="font-bold text-[#55536B]">Monthly upload ({data.myWork.month})</p>
                <div className="mt-1">
                  <StatusBadge
                    label={
                      data.myWork.analystMonthlyUploaded
                        ? "Uploaded"
                        : data.closureStatus.isClosed
                          ? "Paused · Schools closed"
                          : "Due 1st, 2:00 PM EAT"
                    }
                    tone={data.myWork.analystMonthlyUploaded ? "green" : "navy"}
                  />
                </div>
              </div>
              <Link
                href="/department/analyst"
                className="self-start inline-flex items-center gap-1 rounded-full border border-[#D4D6E4] bg-white px-3 py-1 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                Open Data Analyst <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>
          </div>
        </SpotlightCard>
      ) : null}

      {/* Row 3: Score Trend Chart + Score Bands Donut */}
      <div className="grid gap-6 lg:grid-cols-3">
        <SpotlightCard className="lg:col-span-2 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Weekly observation trend
              </h2>
              <InfoTip text="Tracks up to 8 active Saturday–Wednesday school weeks so you can spot rising or dipping scores over time." />
            </div>
            <div className="inline-flex rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setTrendMetric("avgPct")}
                className={`rounded-lg px-3 py-1 transition-colors ${
                  trendMetric === "avgPct"
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:text-[#1B1361]"
                }`}
              >
                Avg Score %
              </button>
              <button
                type="button"
                onClick={() => setTrendMetric("lessons")}
                className={`rounded-lg px-3 py-1 transition-colors ${
                  trendMetric === "lessons"
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:text-[#1B1361]"
                }`}
              >
                Lessons Count
              </button>
            </div>
          </div>
          {data.weeklyTrend.length > 0 ? (
            <ScoreTrendAreaChart data={data.weeklyTrend} metric={trendMetric} />
          ) : (
            <EmptyState
              title="No weekly trend data yet"
              description="Run Sheet Sync or record observations in App B to populate weekly trends."
              actionLabel={canObserve ? "Open observations" : "Open charts"}
              actionHref={canObserve ? "/observations" : "/people/observers"}
            />
          )}
        </SpotlightCard>

        <SpotlightCard className="p-6 flex flex-col justify-between">
          <div className="mb-3 flex items-center">
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Observation score bands
            </h2>
            <InfoTip text="Green: 85% and above · Developing: 50%–84% · Red Flag: below 50% (requires follow-up)." />
          </div>
          <ScoreBandsDonutChart
            green={data.kpi.band.green}
            amber={data.kpi.band.amber}
            red={data.kpi.band.red}
          />
          <div className="mt-4 pt-3 border-t border-[#E4E6F0] flex items-center justify-between text-xs">
            <span className="text-[#55536B]">Active teachers observed</span>
            <span className="font-bold text-[#1B1361] tabular-nums">
              {data.kpi.teachersObserved} / {data.kpi.teachersActive}
            </span>
          </div>
        </SpotlightCard>
      </div>

      {/* Row 4: Team Target Leaderboard + Watch List (+ Urgent Action Items when permitted) */}
      <div className={`grid gap-6 ${canActions ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        <SpotlightCard className="p-6 space-y-4">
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
            <p className="text-xs text-[#55536B] py-6 text-center">No observations in this period.</p>
          ) : (
            <div className="space-y-3">
              {data.observerProgress.map((obs) => (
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

        <SpotlightCard className="p-6 space-y-4">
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
            <div className="rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] p-4 flex items-center gap-2.5 text-xs font-medium text-[#24400A]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>No teachers currently below 65% across three consecutive weeks.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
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
          <SpotlightCard className="p-6 space-y-4">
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
              <p className="text-xs text-[#55536B] py-6 text-center">No open actions remaining.</p>
            ) : (
              <div className="space-y-2.5">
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

      {/* Row 5: Campus Performance Comparison (keeps New Hargeisa split into 3 units) */}
      <SpotlightCard className="p-6 space-y-3">
        <div className="flex items-center">
          <h2 className="font-serif text-base font-bold text-[#1B1361]">
            Campus performance comparison
          </h2>
          <InfoTip text="Groups New Hargeisa into its 3 section units and separates Badacas Boys and Girls Secondary." />
        </div>
        {data.campusPerformance.length > 0 ? (
          <CampusBarChart data={data.campusPerformance} />
        ) : (
          <p className="text-xs text-[#55536B] py-10 text-center">No campus observations in this period.</p>
        )}
      </SpotlightCard>

      {/* Row 6: Recent Observations with Section Filter Chips + PDF Links */}
      <SpotlightCard className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Latest observations
            </h2>
            <p className="text-xs text-[#55536B]">Synced from Lesson Observation app (App B)</p>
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
            title="No observations in this filter"
            description="Adjust the filter chips above or select a wider reporting period."
            actionLabel={canLessonForm ? "Observe lesson" : undefined}
            actionHref={canLessonForm ? "/observations?tab=rubric" : undefined}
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
  );
}
