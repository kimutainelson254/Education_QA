"use client";

import Link from "next/link";
import { CalendarOff, Settings } from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import type { SchoolClosureStatus } from "@/lib/qa/rules";

/**
 * Calm notice banner displayed on Overview, Workplans, Reports, and Notifications
 * whenever today (or the viewed period) falls on a school holiday, break, or outside
 * configured semester dates so staff clearly see that reporting & workplans are paused.
 */
export function SchoolClosedBanner({
  status,
  context = "all",
  isHod = false,
  className = "",
}: {
  status?: SchoolClosureStatus | null;
  context?: "all" | "workplans" | "daily" | "weekly" | "monthly" | "notifications";
  isHod?: boolean;
  className?: string;
}) {
  if (!status?.isClosed) return null;

  const contextMessage =
    context === "workplans"
      ? "No campus workplans or daily/weekly reports are expected while schools are closed."
      : context === "daily"
        ? "No daily visit report is due today while schools are closed — deadlines pause automatically."
        : context === "weekly"
          ? "No weekly report is due for a closed school period — deadlines and reminders are paused."
          : context === "monthly"
            ? "Reporting deadlines and reminders are paused while schools are closed and resume when classes reopen."
            : context === "notifications"
              ? "Scheduled bell & email deadline reminders are automatically paused until schools reopen."
              : status.detail;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print rounded-2xl border border-[#CBD7EB] bg-gradient-to-br from-[#F2F6FC] via-white to-[#FAFBFD] px-4 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6EEF9] text-[#1B1361]">
          <CalendarOff className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-sm font-bold text-[#1B1361]">
              {status.title}
            </h2>
            <span className="inline-flex items-center rounded-full border border-[#E9D796] bg-[#FDF8E8] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7A5D0B]">
              Reporting &amp; Workplans Paused
            </span>
          </div>
          <p className="text-xs text-[#55536B] leading-relaxed">
            {contextMessage}
            {status.reopensOn ? (
              <>
                {" "}
                Next active school day:{" "}
                <strong className="text-[#1B1361] tabular-nums">
                  {formatDateDMY(status.reopensOn)}
                </strong>
                .
              </>
            ) : null}
          </p>
        </div>
      </div>

      {isHod ? (
        <Link
          href="/settings"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] transition-colors"
        >
          <Settings className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Calendar settings
        </Link>
      ) : null}
    </div>
  );
}
