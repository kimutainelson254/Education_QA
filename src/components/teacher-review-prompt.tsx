"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardCheck, UserCheck, X } from "lucide-react";
import { formatDateDMY } from "@/lib/qa/date-format";

interface ReviewSummaryResponse {
  isCampusLeader?: boolean;
  campusScope?: string;
  readOnlyPreview?: boolean;
  canReviewMutate?: boolean;
  trackSummary?: {
    english: number;
    arabic: number;
    somali: number;
    unassigned: number;
  };
  reviewStatus?: {
    neverReviewed: boolean;
    due: boolean;
    daysSinceReview: number | null;
    daysUntilNextReview: number;
    lastReviewedAt: string | null;
    nextDueDateIso: string | null;
  };
  teachers?: Array<{ status: string }>;
}

const SESSION_DISMISS_KEY = "elm_teacher_review_snoozed_v1";

/**
 * Prompts Principals and Headteachers on their first sign-in and every 5 weeks (35 days)
 * to verify new hires and remove departed teachers from their campus roster.
 */
export function TeacherReviewPrompt({
  enabled = false,
}: {
  enabled?: boolean;
}) {
  const [info, setInfo] = useState<ReviewSummaryResponse | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmedBanner, setConfirmedBanner] = useState("");

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const t = window.setTimeout(async () => {
      try {
        if (window.sessionStorage.getItem(SESSION_DISMISS_KEY) === "1") {
          setDismissed(true);
          return;
        }
        const cachedRaw = window.sessionStorage.getItem("elm_teacher_review_cache_v1");
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as { ts: number; data: ReviewSummaryResponse };
          if (cached && Date.now() - cached.ts < 300_000) {
            if (active) setInfo(cached.data);
            return;
          }
        }
      } catch {
        // ignore storage restrictions
      }
      try {
        const res = await fetch("/api/people/teachers/review");
        if (!res.ok) return;
        const json = (await res.json()) as ReviewSummaryResponse;
        try {
          window.sessionStorage.setItem(
            "elm_teacher_review_cache_v1",
            JSON.stringify({ ts: Date.now(), data: json })
          );
        } catch {
          // ignore
        }
        if (active) setInfo(json);
      } catch {
        // silent background check
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [enabled]);

  if (!enabled) return null;
  if (confirmedBanner) {
    return (
      <div className="rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-xs font-medium text-[#24400A] flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
          {confirmedBanner}
        </span>
        <button
          type="button"
          onClick={() => setConfirmedBanner("")}
          className="text-[#24400A]/80 hover:text-[#24400A]"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const status = info?.reviewStatus;
  if (!info || !status?.due || dismissed) return null;

  const activeCount = (info.teachers || []).filter((t) => t.status === "Active").length;
  const unassignedCount = info.trackSummary?.unassigned ?? 0;
  const isFirstLogin = status.neverReviewed;

  async function quickConfirm() {
    if (confirming || info?.readOnlyPreview || !info?.canReviewMutate) return;
    setConfirming(true);
    try {
      const res = await fetch("/api/people/teachers/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm_review", addedCount: 0, leftCount: 0 }),
      });
      const json = (await res.json()) as {
        reviewStatus?: ReviewSummaryResponse["reviewStatus"];
      };
      if (res.ok) {
        const nextIso = json.reviewStatus?.nextDueDateIso;
        setInfo((prev) =>
          prev && json.reviewStatus ? { ...prev, reviewStatus: json.reviewStatus } : null
        );
        setConfirmedBanner(
          `Campus teacher roster confirmed (${activeCount} active teacher${activeCount === 1 ? "" : "s"}). Next 5-week review due ${nextIso ? formatDateDMY(nextIso) : "in 5 weeks"}.`
        );
      }
    } finally {
      setConfirming(false);
    }
  }

  function snoozeThisSession() {
    try {
      window.sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    } catch {
      // ignore
    }
    setDismissed(true);
  }

  return (
    <div
      role="region"
      aria-label="Campus teacher roster review"
      className="rounded-2xl border-2 border-[#C9A227] bg-gradient-to-r from-[#FDF8E7] via-white to-[#FAFBFD] p-4 sm:p-5 shadow-sm space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C9A227]/20 text-[#1B1361]">
            <ClipboardCheck className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="space-y-1">
            <p className="font-serif text-sm sm:text-base font-bold text-[#1B1361]">
              {isFirstLogin
                ? `Welcome! Review ${info.campusScope || "your campus"} teachers`
                : `5-week teacher roster review due (${info.campusScope || "your campus"})`}
            </p>
            <p className="text-xs text-[#55536B]">
              {isFirstLogin
                ? `You currently have ${activeCount} active teacher${activeCount === 1 ? "" : "s"} listed. Remove leavers, add new hires, and check that teachers are placed in English Medium, Arabic, or Somali${unassignedCount > 0 ? ` (${unassignedCount} still untagged)` : ""}.`
                : `It has been ${status.daysSinceReview ?? 35}+ days since the last check (${activeCount} active). Verify leavers, new hires, and English Medium / Arabic / Somali track placements${unassignedCount > 0 ? ` (${unassignedCount} untagged)` : ""}.`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={snoozeThisSession}
          className="rounded-lg p-1 text-[#55536B] hover:bg-[#EEEDF7]"
          title="Remind me next time I sign in"
          aria-label="Remind me later"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <Link
          href="/people/teachers"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 font-semibold text-white hover:opacity-95"
        >
          <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
          Review teachers now
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </Link>
        {!info.readOnlyPreview && info.canReviewMutate ? (
          <button
            type="button"
            disabled={confirming}
            onClick={() => void quickConfirm()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#24400A]" strokeWidth={2} />
            {confirming ? "Confirming..." : "All teachers are up to date"}
          </button>
        ) : (
          <span className="text-[11px] font-medium text-[#7A5F0A]">
            Preview mode — roster edits locked
          </span>
        )}
      </div>
    </div>
  );
}
