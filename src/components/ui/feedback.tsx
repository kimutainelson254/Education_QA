"use client";

import Link from "next/link";
import { AlertCircle, ArrowDownRight, ArrowUpRight, Inbox, type LucideIcon } from "lucide-react";
import { AnimatedNumber, SpotlightCard } from "./motion-primitives";

export function KpiSparkCard({
  label,
  value,
  decimals = 0,
  suffix = "",
  deltaLabel,
  deltaPositive,
  icon: Icon,
  sparkValues = [],
  variant = "surface",
  href,
}: {
  label: string;
  value: number;
  decimals?: number;
  suffix?: string;
  deltaLabel?: string;
  deltaPositive?: boolean;
  icon: LucideIcon;
  sparkValues?: number[];
  variant?: "hero" | "surface";
  href?: string;
}) {
  const isHero = variant === "hero";
  const strokeColor = isHero
    ? "#C9A227"
    : deltaPositive === false
      ? "#B42318"
      : "#1B1361";

  const pts =
    sparkValues.length >= 2
      ? sparkValues
      : [45, 58, 52, 68, 63, 76];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * 78 + 2;
    const y = 30 - ((v - min) / span) * 24;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const inner = (
    <SpotlightCard variant={variant} className="p-5 h-full">
      <div className="flex items-start justify-between gap-3">
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
            isHero ? "bg-white/12 text-[#C9A227]" : "bg-[#EEEDF7] text-[#1B1361]"
          }`}
        >
          <Icon className="h-4.5 w-4.5" strokeWidth={1.75} />
        </div>

        <svg width="82" height="34" viewBox="0 0 82 34" aria-hidden="true" className="shrink-0">
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={coords.join(" ")}
          />
        </svg>
      </div>

      <div className="mt-4">
        <p className={`text-xs font-medium ${isHero ? "text-[#D8D5F2]" : "text-[#55536B]"}`}>
          {label}
        </p>
        <p className="mt-1 font-serif text-3xl font-bold tracking-tight">
          <AnimatedNumber value={value} decimals={decimals} suffix={suffix} />
        </p>
      </div>

      {deltaLabel ? (
        <div className="mt-2.5 flex items-center gap-1 text-xs font-semibold">
          {deltaPositive === true ? (
            <ArrowUpRight
              className={`h-3.5 w-3.5 ${isHero ? "text-[#A6E67A]" : "text-[#15803D]"}`}
              strokeWidth={2}
            />
          ) : deltaPositive === false ? (
            <ArrowDownRight
              className={`h-3.5 w-3.5 ${isHero ? "text-[#FCA5A5]" : "text-[#B42318]"}`}
              strokeWidth={2}
            />
          ) : null}
          <span
            className={
              isHero
                ? "text-[#DFDCF5]"
                : deltaPositive === true
                  ? "text-[#15803D]"
                  : deltaPositive === false
                    ? "text-[#B42318]"
                    : "text-[#55536B]"
            }
          >
            {deltaLabel}
          </span>
        </div>
      ) : null}
    </SpotlightCard>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] rounded-2xl">
        {inner}
      </Link>
    );
  }
  return inner;
}

export function StatusBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "green" | "amber" | "red" | "navy" | "neutral";
}) {
  const styles: Record<string, string> = {
    green: "bg-[#EEF6E2] text-[#24400A] border-[#CFE5AE]",
    amber: "bg-[#FDF3E1] text-[#8A5300] border-[#F3D9A6]",
    red: "bg-[#FDECEA] text-[#B42318] border-[#F1B7B1]",
    navy: "bg-[#EEEDF7] text-[#1B1361] border-[#CFCDE0]",
    neutral: "bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        styles[tone] || styles.neutral
      }`}
    >
      {label}
    </span>
  );
}

/**
 * Three-part UX error card: what happened, why, and what to do next.
 */
export function UxErrorBanner({
  title,
  reason,
  nextStep,
}: {
  title: string;
  reason?: string;
  nextStep?: string;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-[#F1B7B1] bg-[#FDECEA] p-4 text-sm text-[#7A1C14]"
    >
      <AlertCircle className="h-5 w-5 shrink-0 text-[#B42318] mt-0.5" strokeWidth={1.75} />
      <div className="space-y-1">
        <p className="font-semibold text-[#B42318]">{title}</p>
        {reason ? <p className="text-xs leading-relaxed">{reason}</p> : null}
        {nextStep ? <p className="text-xs font-semibold text-[#18153A]">{nextStep}</p> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#D3D5E4] bg-white px-6 py-10 text-center space-y-3">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEEDF7] text-[#1B1361]">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="space-y-1">
        <p className="font-serif text-base font-bold text-[#1B1361]">{title}</p>
        <p className="mx-auto max-w-md text-xs text-[#55536B] leading-relaxed">{description}</p>
      </div>
      {actionLabel && actionHref ? (
        <div className="pt-1">
          <Link
            href={actionHref}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            {actionLabel}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="animate-pulse rounded-2xl border border-[#E4E6F0] bg-white p-6 space-y-3">
      <div className="h-4 w-40 rounded bg-[#ECEDF5]" />
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-3.5 w-full rounded bg-[#F3F4F9]" />
      ))}
    </div>
  );
}
