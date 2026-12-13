"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { applyPageOrientation, type PrintOrientationType } from "@/lib/qa/print";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  Inbox,
  Info,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatedNumber, SpotlightCard } from "./motion-primitives";

export function TriColourBar({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-1 w-full shrink-0 ${className}`}>
      <div className="flex-1 bg-[#1B1361]" />
      <div className="flex-1 bg-[#C9A227]" />
      <div className="flex-1 bg-[#8BBD42]" />
    </div>
  );
}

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
  accentColor,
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
  accentColor?: string;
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

/** Compact click-to-toggle (i) popover matching elm_revamp_preview.html `.elm-info-btn`. */
export function InfoTip({ text, label = "More information" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="no-print relative inline-flex items-center ml-1.5 align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${
          open
            ? "border-[#1B1361] bg-[#1B1361] text-white"
            : "border-[#CFCDE0] bg-[#EEEDF7] text-[#1B1361] hover:bg-[#1B1361] hover:text-white"
        }`}
      >
        <Info className="h-3 w-3" strokeWidth={2.2} />
      </button>
      {open ? (
        <span
          role="tooltip"
          className="absolute left-0 top-6 z-40 w-64 rounded-xl border border-[#CFCDE0] bg-[#1B1361] p-3 text-[11px] font-normal leading-relaxed text-white shadow-xl"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  size = "md",
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
}) {
  const pad = size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs";
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = opt === value;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`rounded-full border font-semibold transition-colors ${pad} ${
              active
                ? "border-[#1B1361] bg-[#1B1361] text-white shadow-xs"
                : "border-[#D4D6E4] bg-white text-[#18153A] hover:bg-[#EEEDF7]"
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

export function PdfLink({
  href,
  label = "Open PDF",
}: {
  href: string;
  label?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-bold text-[#1B1361] underline decoration-[#8BBD42] decoration-2 underline-offset-2 hover:text-[#2B2180]"
    >
      <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      <span>{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
    </a>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "danger",
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#110C40]/55 p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3 className="font-serif text-lg font-bold text-[#1B1361]">{title}</h3>
          <p className="text-xs text-[#55536B] leading-relaxed">{description}</p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#D4D6E4] bg-white px-4 py-2 text-xs font-semibold text-[#18153A] hover:bg-[#F6F7FB]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              tone === "danger" ? "bg-[#B42318]" : "bg-[#1B1361]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Accessible toast with aria-live polite announcement and optional Undo action. */
export function ToastBanner({
  message,
  undoLabel = "Undo",
  onUndo,
  onDismiss,
}: {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-16 lg:bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-[#CFE5AE] bg-[#1B1361] px-4 py-3 text-xs font-medium text-white shadow-xl"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8BBD42]" strokeWidth={2} />
      <span className="flex-1 leading-relaxed">{message}</span>
      {onUndo ? (
        <button
          type="button"
          onClick={onUndo}
          className="rounded-lg bg-[#C9A227] px-2.5 py-1 text-[11px] font-bold text-[#1B1361] hover:opacity-95"
        >
          {undoLabel}
        </button>
      ) : null}
      {onDismiss ? (
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={onDismiss}
          className="rounded-lg p-1 text-white/75 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Official ELM International Schools letterhead rendered only in PDF / print exports.
 */
export function PrintLetterhead({
  title,
  subtitle,
  meta,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
}) {
  return (
    <div className="hidden print-only mb-4 border-b-2 border-[#1B1361] pb-3">
      <div className="flex items-center justify-between gap-4 border-b border-[#C9A227] pb-2.5">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/elm-crest.png"
            alt="ELM International Schools"
            className="h-11 w-11 rounded-lg border border-[#E4E6F0] bg-white object-contain p-0.5"
          />
          <div>
            <p className="font-serif text-base font-extrabold tracking-wide text-[#1B1361] uppercase leading-tight">
              ELM International Schools
            </p>
            <p className="text-[11px] font-semibold tracking-wider text-[#7A5F0A] uppercase">
              Quality Assurance and Standards Department
            </p>
          </div>
        </div>
        {meta ? (
          <div className="text-right text-[11px] font-medium text-[#374151] tabular-nums">
            {meta}
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-lg font-bold text-[#1B1361]">{title}</h2>
        {subtitle ? (
          <p className="text-xs font-medium text-[#374151] tabular-nums">{subtitle}</p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Sets page orientation in document.head whenever a printable view mounts.
 */
export function PrintOrientation({ orientation }: { orientation: PrintOrientationType }) {
  useEffect(() => {
    applyPageOrientation(orientation);
    return () => {
      if (orientation !== "portrait") applyPageOrientation("portrait");
    };
  }, [orientation]);
  return null;
}

export function AiActionStatus({
  status,
}: {
  status: { ok: boolean; text: string } | null;
}) {
  if (!status) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
        status.ok
          ? "border-[#CFE5AE] bg-[#EEF6E2] text-[#24400A]"
          : "border-[#F1B7B1] bg-[#FEF3F2] text-[#B42318]"
      }`}
    >
      {status.ok ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      ) : (
        <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      )}
      <span>{status.text}</span>
    </div>
  );
}
