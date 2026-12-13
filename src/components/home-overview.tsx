"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Flag,
} from "lucide-react";
import type { HomeOverviewData, OverviewPeriod } from "@/lib/qa/overview";
import { KpiSparkCard, StatusBadge, EmptyState } from "./ui/feedback";
import { FadeSection, SpotlightCard } from "./ui/motion-primitives";
import {
  CampusBarChart,
  ScoreBandsDonutChart,
  ScoreTrendAreaChart,
} from "./ui/charts";

const PERIODS: Array<{ key: OverviewPeriod; label: string }> = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "term", label: "Last 90 days" },
  { key: "all", label: "All term" },
];

export function HomeOverview({
  userName,
  data,
}: {
  userName: string;
  data: HomeOverviewData;
}) {
  const [trendMetric, setTrendMetric] = useState<"avgPct" | "lessons">("avgPct");

  const lessonsDelta = !data.fromDate
    ? `${data.kpi.teachersObserved} of ${data.kpi.teachersActive} active teachers observed`
    : (() => {
        const diff = data.kpi.lessons - data.kpi.lessonsPrev;
        return `${diff >= 0 ? "+" : ""}${diff} vs previous period`;
      })();

  const avgDelta =
    data.kpi.avgScore !== null && data.kpi.avgScorePrev !== null
      ? `${data.kpi.avgScore - data.kpi.avgScorePrev >= 0 ? "+" : ""}${(
          data.kpi.avgScore - data.kpi.avgScorePrev
        ).toFixed(1)} pts vs previous`
      : data.scope === "all"
        ? "All campuses combined"
        : "Your observations";

  return (
    <div className="space-y-6">
      {/* Header & period selector */}
      <FadeSection className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1B1361] tracking-tight">
            Welcome back, {userName.split(" ")[0]}
          </h1>
          <p className="text-sm text-[#55536B] mt-0.5">
            {data.scope === "all"
              ? `Department quality overview · ${data.periodLabel}`
              : `Your teaching & campus quality overview · ${data.periodLabel}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm">
          {PERIODS.map((p) => {
            const active = data.period === p.key;
            return (
              <Link
                key={p.key}
                href={`/?period=${p.key}`}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:bg-[#EEEDF7] hover:text-[#1B1361]"
                }`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
      </FadeSection>

      {/* Row 1: 4 Hero KPI Spark Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiSparkCard
          variant="hero"
          label="Lessons observed"
          value={data.kpi.lessons}
          deltaLabel={lessonsDelta}
          deltaPositive={data.fromDate ? data.kpi.lessons >= data.kpi.lessonsPrev : true}
          icon={Eye}
          sparkValues={data.kpi.lessonsSpark}
          href="/observations"
        />
        <KpiSparkCard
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
          href="/observations"
        />
        <KpiSparkCard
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
          href="/observations?band=red"
        />
        <KpiSparkCard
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
      </div>

      {/* Row 2: Score Trend Chart + Score Bands Donut */}
      <div className="grid gap-6 lg:grid-cols-3">
        <SpotlightCard className="lg:col-span-2 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Weekly observation trend
              </h2>
              <p className="text-xs text-[#55536B]">
                Recent 8 active school weeks (Saturday–Wednesday cycle)
              </p>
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
              actionLabel="Open observations"
              actionHref="/observations"
            />
          )}
        </SpotlightCard>

        <SpotlightCard className="p-6 flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Observation score bands
            </h2>
            <p className="text-xs text-[#55536B]">
              Quality thresholds: Green &ge;85%, Red &lt;50%
            </p>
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

      {/* Row 3: My Reporting Progress + Team Target Leaderboard + Watch List */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* My Work & Deadlines */}
        <SpotlightCard className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">Your reporting cycle</h2>
              <p className="text-xs text-[#55536B]">
                Week {data.myWork.weekStart} to {data.myWork.weekEnd}
              </p>
            </div>
            <Link
              href="/reports/daily"
              className="text-xs font-semibold text-[#1B1361] hover:underline inline-flex items-center gap-1"
            >
              Submit <ArrowRight className="h-3 w-3" strokeWidth={2} />
            </Link>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-[#F6F7FB] p-3 flex items-center justify-between">
              <span className="font-medium text-[#18153A]">Daily visits filed this week</span>
              <span className="font-bold text-[#1B1361] tabular-nums">
                {data.myWork.dailyDays} / {data.myWork.schoolDays} days
              </span>
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3 flex items-center justify-between">
              <span className="font-medium text-[#18153A]">Your lessons vs target</span>
              <span className="font-bold text-[#1B1361] tabular-nums">
                {data.myWork.lessonsThisWeek} / {data.myWork.lessonTarget}
              </span>
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3 flex items-center justify-between">
              <span className="font-medium text-[#18153A]">Weekly report ({data.myWork.weekStart})</span>
              <StatusBadge
                label={data.myWork.weeklyFiled ? "Submitted" : "Due Thu 13:00"}
                tone={data.myWork.weeklyFiled ? "green" : "amber"}
              />
            </div>
            <div className="rounded-xl bg-[#F6F7FB] p-3 flex items-center justify-between">
              <span className="font-medium text-[#18153A]">Monthly report ({data.myWork.month})</span>
              <StatusBadge
                label={data.myWork.monthlyFiled ? "Submitted" : "Pending"}
                tone={data.myWork.monthlyFiled ? "green" : "navy"}
              />
            </div>
          </div>
        </SpotlightCard>

        {/* Observers vs Target Leaderboard (Nexora style) */}
        <SpotlightCard className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Observers vs target
              </h2>
              <p className="text-xs text-[#55536B]">Top active observers this period</p>
            </div>
            <Link
              href="/observations"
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

        {/* Teacher Watch List (<65% for 3 consecutive weeks) */}
        <SpotlightCard className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Teacher watch list
              </h2>
              <p className="text-xs text-[#55536B]">Below 65% for 3 consecutive weeks</p>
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
              {data.watchList.map((t) => (
                <Link
                  key={t.teacherName}
                  href={`/observations?q=${encodeURIComponent(t.teacherName)}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#F3D9A6] bg-[#FDF9EE] px-3 py-2 text-xs hover:border-[#C9A227] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#18153A] truncate">{t.teacherName}</p>
                    <p className="text-[11px] text-[#55536B] truncate">
                      {t.campus} · {t.observationsCount} obs
                    </p>
                  </div>
                  <StatusBadge label={`${t.averagePct}%`} tone="amber" />
                </Link>
              ))}
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* Row 4: Campus Unit Chart + Action Items + Recent Observations */}
      <div className="grid gap-6 lg:grid-cols-3">
        <SpotlightCard className="lg:col-span-2 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Campus performance comparison
              </h2>
              <p className="text-xs text-[#55536B]">
                Average observation score % across reporting campus units
              </p>
            </div>
          </div>
          {data.campusPerformance.length > 0 ? (
            <CampusBarChart data={data.campusPerformance} />
          ) : (
            <p className="text-xs text-[#55536B] py-10 text-center">No campus observations in this period.</p>
          )}
        </SpotlightCard>

        <SpotlightCard className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Urgent action items
              </h2>
              <p className="text-xs text-[#55536B]">Open &amp; escalated (&gt;14 days)</p>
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
      </div>

      {/* Row 5: Recent Observations quick feed */}
      <SpotlightCard className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-base font-bold text-[#1B1361]">
              Recent lesson observations
            </h2>
            <p className="text-xs text-[#55536B]">
              Synced from the Lesson Observation app (App B)
            </p>
          </div>
          <Link
            href="/observations"
            className="text-xs font-semibold text-[#1B1361] hover:underline inline-flex items-center gap-1"
          >
            All observations <ArrowRight className="h-3 w-3" strokeWidth={2} />
          </Link>
        </div>
        {data.recentObservations.length === 0 ? (
          <EmptyState
            title="No observations in this period"
            description="Record a classroom lesson observation or widen the period filter above."
            actionLabel="Observe lesson"
            actionHref="/observations?tab=rubric"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4E6F0] text-[#55536B]">
                  <th className="py-2.5 pr-3 text-left font-semibold">Date</th>
                  <th className="py-2.5 pr-3 text-left font-semibold">Teacher</th>
                  <th className="py-2.5 pr-3 text-left font-semibold">Campus</th>
                  <th className="py-2.5 pr-3 text-left font-semibold">Subject</th>
                  <th className="py-2.5 pr-3 text-left font-semibold">Observer</th>
                  <th className="py-2.5 text-right font-semibold">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1F7]">
                {data.recentObservations.map((o) => (
                  <tr key={o.id} className="hover:bg-[#F6F7FB]/70">
                    <td className="py-2.5 pr-3 tabular-nums text-[#55536B] whitespace-nowrap">
                      {o.observedDate}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-[#18153A]">{o.teacherName}</td>
                    <td className="py-2.5 pr-3 text-[#55536B]">{o.campus}</td>
                    <td className="py-2.5 pr-3 text-[#55536B]">{o.subject || "—"}</td>
                    <td className="py-2.5 pr-3 text-[#55536B]">{o.observerName}</td>
                    <td className="py-2.5 text-right">
                      <StatusBadge
                        label={`${o.percentage}%`}
                        tone={
                          o.percentage >= 85 ? "green" : o.percentage < 50 ? "red" : "amber"
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
