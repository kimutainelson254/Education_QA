"use client";

import Link from "next/link";
import { CalendarOff, Settings } from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";

function pauseBadgeForRole(userRole?: string): string {
  if (userRole === "Data Analyst") return "Uploads & Workplans Paused";
  if (isSchoolLeaderRole(userRole)) return "Observations Paused";
  if (userRole === "Education Manager") return "School Break";
  return "Reporting & Workplans Paused";
}

/**
 * Minimalist role-specific notice banner displayed when today (or a viewed week/month)
 * falls outside semester dates, during a full break, or during a section-specific holiday.
 */
export function SchoolClosedBanner({
  status,
  userRole,
  isHod = false,
  className = "",
}: {
  status?: SchoolClosureStatus | null;
  context?: "all" | "workplans" | "daily" | "weekly" | "monthly" | "notifications";
  userRole?: string;
  isHod?: boolean;
  className?: string;
}) {
  if (!status || (!status.isClosed && !status.isPartial)) return null;

  const isPartial = !status.isClosed && Boolean(status.isPartial);
  const badgeLabel = isPartial ? "Partial Break" : pauseBadgeForRole(userRole);
  const closedList = (status.closedSections || []).join(", ");
  const openList = (status.openSections || []).join(", ");

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print rounded-2xl border px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3 ${
        isPartial
          ? "border-[#E9D796] bg-[#FDF8E8]/70"
          : "border-[#CBD7EB] bg-gradient-to-br from-[#F2F6FC] via-white to-[#FAFBFD]"
      } ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            isPartial ? "bg-[#F5E6B3] text-[#7A5D0B]" : "bg-[#E6EEF9] text-[#1B1361]"
          }`}
        >
          <CalendarOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-sm font-bold text-[#1B1361]">
              {status.title}
            </h2>
            <span className="inline-flex items-center rounded-full border border-[#E9D796] bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7A5D0B]">
              {badgeLabel}
            </span>
          </div>
          {isPartial ? (
            <p className="text-xs text-[#55536B]">
              {closedList} closed · <span className="text-[#1B1361] font-medium">{openList} active</span>
              {status.reopensOn ? (
                <>
                  {" "}
                  · Resumes{" "}
                  <strong className="text-[#1B1361] tabular-nums">
                    {formatDateDMY(status.reopensOn)}
                  </strong>
                </>
              ) : null}
            </p>
          ) : status.reopensOn ? (
            <p className="text-xs text-[#55536B]">
              Next active school day:{" "}
              <strong className="text-[#1B1361] tabular-nums">
                {formatDateDMY(status.reopensOn)}
              </strong>
            </p>
          ) : null}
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
