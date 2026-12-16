"use client";

import Link from "next/link";
import { ArrowRight, CalendarCheck2, CheckCircle2, Sparkles, Target } from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { StatusBadge } from "./feedback";

export interface TargetProgressProps {
  lessonsToday: number;
  dailyTargetToday: number;
  perDayTarget: number;
  lessonsThisWeek: number;
  weeklyTarget: number;
  schoolDaysInWeek: number;
  holidaysInWeek: number;
  isSchoolDayToday: boolean;
  weekStart: string;
  weekEnd: string;
  actionHref?: string;
  actionLabel?: string;
  compact?: boolean;
}

/**
 * Reusable progress & celebration card displaying daily and holiday-adjusted weekly
 * observation targets for both Headteachers/Principals (1/day -> 5/week) and QUASO officers.
 */
export function TargetProgressBanner({
  lessonsToday,
  dailyTargetToday,
  perDayTarget,
  lessonsThisWeek,
  weeklyTarget,
  schoolDaysInWeek,
  holidaysInWeek,
  isSchoolDayToday,
  weekStart,
  weekEnd,
  actionHref,
  actionLabel = "Observe a lesson",
  compact = false,
}: TargetProgressProps) {
  if (perDayTarget <= 0 && weeklyTarget <= 0) return null;

  const dailyMet = isSchoolDayToday && dailyTargetToday > 0 && lessonsToday >= dailyTargetToday;
  const weeklyMet = weeklyTarget > 0 && lessonsThisWeek >= weeklyTarget;
  const weeklyPct =
    weeklyTarget > 0 ? Math.min(100, Math.round((lessonsThisWeek / weeklyTarget) * 100)) : 100;
  const remainingToday = Math.max(0, dailyTargetToday - lessonsToday);
  const remainingWeek = Math.max(0, weeklyTarget - lessonsThisWeek);

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors ${
        weeklyMet
          ? "border-[#CFE5AE] bg-gradient-to-br from-[#F4FAEC] via-white to-[#FAFBFD]"
          : dailyMet
            ? "border-[#D6E6B8] bg-gradient-to-br from-[#F7FBF1] via-white to-[#FAFBFD]"
            : "border-[#E4E6F0] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
              weeklyMet || dailyMet
                ? "bg-[#8BBD42] text-white"
                : "bg-[#EEEDF7] text-[#1B1361]"
            }`}
          >
            {weeklyMet || dailyMet ? (
              <Sparkles className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Target className="h-4 w-4" strokeWidth={1.75} />
            )}
          </span>
          <div>
            <h2 className="font-serif text-sm sm:text-base font-bold text-[#1B1361]">
              {weeklyMet
                ? "Weekly observation target achieved"
                : dailyMet
                  ? "Daily observation target met"
                  : "Daily & weekly observation targets"}
            </h2>
            <p className="text-[11px] text-[#55536B]">
              Week {formatDateDMY(weekStart)} – {formatDateDMY(weekEnd)} · {perDayTarget} lesson
              {perDayTarget === 1 ? "" : "s"}/school day
              {holidaysInWeek > 0
                ? ` · Adjusted for ${holidaysInWeek} holiday/non-school day${holidaysInWeek === 1 ? "" : "s"} (${schoolDaysInWeek} active day${schoolDaysInWeek === 1 ? "" : "s"})`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {weeklyMet ? (
            <StatusBadge label={`Weekly goal met (${lessonsThisWeek}/${weeklyTarget})`} tone="green" />
          ) : null}
          {!weeklyMet && dailyMet ? (
            <StatusBadge label={`Daily goal met (${lessonsToday}/${dailyTargetToday})`} tone="green" />
          ) : null}
          {actionHref ? (
            <Link
              href={actionHref}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              {actionLabel} <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          ) : null}
        </div>
      </div>

      <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2"} text-xs`}>
        {/* Daily status */}
        <div
          className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 ${
            dailyMet
              ? "border-[#CFE5AE] bg-[#EEF6E2]/70"
              : "border-[#E4E6F0] bg-[#FAFBFD]"
          }`}
        >
          <div className="space-y-0.5">
            <p className="font-bold text-[#1B1361] flex items-center gap-1.5">
              <CheckCircle2
                className={`h-3.5 w-3.5 ${dailyMet ? "text-[#24400A]" : "text-[#8C8AA4]"}`}
                strokeWidth={2}
              />
              Today&apos;s target
            </p>
            <p className="text-[11px] text-[#55536B]">
              {!isSchoolDayToday
                ? "Non-school day / holiday — no observations due today."
                : dailyMet
                  ? `Well done — you observed ${lessonsToday} lesson${lessonsToday === 1 ? "" : "s"} today.`
                  : `${remainingToday} lesson${remainingToday === 1 ? "" : "s"} remaining for today.`}
            </p>
          </div>
          <span className="shrink-0 font-serif text-lg font-bold tabular-nums text-[#1B1361]">
            {isSchoolDayToday ? `${lessonsToday} / ${dailyTargetToday}` : `${lessonsToday} / 0`}
          </span>
        </div>

        {/* Weekly progress */}
        <div
          className={`rounded-xl border px-3.5 py-3 space-y-2 ${
            weeklyMet
              ? "border-[#CFE5AE] bg-[#EEF6E2]/70"
              : "border-[#E4E6F0] bg-[#FAFBFD]"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <p className="font-bold text-[#1B1361] flex items-center gap-1.5">
              <CalendarCheck2 className="h-3.5 w-3.5 text-[#C9A227]" strokeWidth={2} />
              This week&apos;s target
            </p>
            <span className="font-serif text-lg font-bold tabular-nums text-[#1B1361]">
              {lessonsThisWeek} / {weeklyTarget}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#E4E6F0] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                weeklyMet
                  ? "bg-[#8BBD42]"
                  : "bg-gradient-to-r from-[#1B1361] to-[#C9A227]"
              }`}
              style={{ width: `${weeklyPct}%` }}
            />
          </div>
          <p className="text-[11px] text-[#55536B]">
            {weeklyTarget === 0
              ? "Holiday break week — weekly target adjusted to 0."
              : weeklyMet
                ? `Completed ${lessonsThisWeek} of ${weeklyTarget} observations for this school week.`
                : `${remainingWeek} lesson${remainingWeek === 1 ? "" : "s"} left to hit this week's target (${weeklyPct}%).`}
          </p>
        </div>
      </div>
    </div>
  );
}
