"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Award, CheckCircle2, ClipboardList, Eye, Flag, Trash2 } from "lucide-react";
import {
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  InfoTip,
  KpiSparkCard,
  PdfLink,
  SkeletonCard,
  StatusBadge,
  ToastBanner,
  TriColourBar,
  UxErrorBanner,
} from "./ui/feedback";
import { FadeSection } from "./ui/motion-primitives";

const CampusBarChart = dynamic(
  () => import("./ui/charts").then((m) => m.CampusBarChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);
const ScoreBandsDonutChart = dynamic(
  () => import("./ui/charts").then((m) => m.ScoreBandsDonutChart),
  { ssr: false, loading: () => <SkeletonCard rows={3} /> }
);
const ScoreTrendAreaChart = dynamic(
  () => import("./ui/charts").then((m) => m.ScoreTrendAreaChart),
  { ssr: false, loading: () => <SkeletonCard rows={4} /> }
);

const DEMO_TREND = [
  { label: "Wk 1", avgPct: 71.2, lessons: 42 },
  { label: "Wk 2", avgPct: 74.5, lessons: 58 },
  { label: "Wk 3", avgPct: 73.1, lessons: 64 },
  { label: "Wk 4", avgPct: 77.8, lessons: 89 },
  { label: "Wk 5", avgPct: 79.4, lessons: 94 },
  { label: "Wk 6", avgPct: 81.0, lessons: 102 },
];

const DEMO_CAMPUSES = [
  { campus: "DEMO TEST KG", avgPct: 84.2, lessons: 28 },
  { campus: "DEMO TEST Primary", avgPct: 76.5, lessons: 44 },
  { campus: "DEMO TEST Secondary", avgPct: 68.1, lessons: 31 },
];

export function DesignShowcase() {
  const [chipVal, setChipVal] = useState<"Good" | "Fair" | "Poor">("Good");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center">
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            ELM QA Design System &amp; Component Kit
          </h1>
          <InfoTip text="Click-for-help tooltips replace long inline instructional text so cards stay scannable." />
        </div>
        <p className="text-sm text-[#55536B] mt-1">
          Navy (#1B1361), gold (#C9A227), leaf green (#8BBD42), Literata + Public Sans typography, Lucide icons, Motion count-ups &amp; spotlight cards, and Recharts visualisations.
        </p>
        <TriColourBar className="mt-3 rounded-full overflow-hidden" />
      </div>

      {/* KPI Cards Row */}
      <FadeSection className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiSparkCard
          variant="hero"
          label="DEMO TEST Lessons Observed"
          value={507}
          deltaLabel="+18% vs previous period"
          deltaPositive
          icon={Eye}
          sparkValues={[32, 48, 41, 67, 88, 95]}
        />
        <KpiSparkCard
          label="Average Lesson Score"
          value={75.4}
          decimals={1}
          suffix="%"
          deltaLabel="+2.3 pts vs last period"
          deltaPositive
          icon={Award}
          sparkValues={[70, 72, 71, 74, 75, 75.4]}
        />
        <KpiSparkCard
          label="Red Flags (<50%)"
          value={9}
          deltaLabel="-3 from previous week"
          deltaPositive
          icon={Flag}
          sparkValues={[14, 12, 11, 12, 10, 9]}
        />
        <KpiSparkCard
          label="Daily Reports Filed"
          value={119}
          deltaLabel="94% on-time rate"
          deltaPositive
          icon={ClipboardList}
          sparkValues={[15, 22, 18, 25, 21, 28]}
        />
      </FadeSection>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
          <h2 className="font-serif text-base font-bold text-[#1B1361]">
            Observation Score Trend (Demo)
          </h2>
          <ScoreTrendAreaChart data={DEMO_TREND} metric="avgPct" />
        </div>
        <div className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
          <h2 className="font-serif text-base font-bold text-[#1B1361]">
            Score Bands Distribution
          </h2>
          <ScoreBandsDonutChart green={180} amber={280} red={47} />
        </div>
      </div>

      {/* Badges, UX Errors, Empty States & Skeleton */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4">
          <h2 className="font-serif text-base font-bold text-[#1B1361]">
            Status Chips &amp; Campus Bar Chart
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <ChipGroup
              options={["Good", "Fair", "Poor"] as const}
              value={chipVal}
              onChange={setChipVal}
            />
            <PdfLink href="#demo-pdf" label="Sample PDF Link" />
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label="Green (>=85%)" tone="green" />
            <StatusBadge label="Watch (<65%)" tone="amber" />
            <StatusBadge label="Overdue (>14d)" tone="red" />
            <StatusBadge label="Synced" tone="navy" />
            <StatusBadge label="Draft" tone="neutral" />
          </div>
          <div className="space-y-2 border-t border-[#ECEDF5] pt-3">
            <p className="text-xs font-semibold text-[#1B1361]">Button Tokens &amp; Destructive Dialog</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => setToastMsg("DEMO TEST action marked closed. Undo available.")}
                className="rounded-xl bg-[#1B1361] px-3.5 py-2 font-semibold text-white hover:opacity-95"
              >
                Primary + Toast
              </button>
              <button
                type="button"
                onClick={() => setToastMsg("Saved secondary preference.")}
                className="rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                Secondary
              </button>
              <button
                type="button"
                className="rounded-xl px-3.5 py-2 font-semibold text-[#55536B] hover:bg-[#EEEDF7]"
              >
                Quiet
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#B42318] px-3.5 py-2 font-semibold text-white hover:opacity-95"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Remove (Dialog)
              </button>
            </div>
          </div>
          <CampusBarChart data={DEMO_CAMPUSES} />
        </div>

        <div className="space-y-4">
          <UxErrorBanner
            title="Your daily report could not be saved."
            reason="A closure note needs at least 10 words describing what action was taken."
            nextStep="Add a few more details in the Closure Note box and press Save again."
          />
          <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] p-4 text-sm font-medium text-[#24400A]">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Success toast standard: clear confirmation naming what changed and next step.</span>
          </div>
          <EmptyState
            title="No observations matching this filter"
            description="Clear the campus filter or open New observation to record a classroom rubric."
            actionLabel="Go to observations"
            actionHref="/observations"
          />
          <SkeletonCard rows={2} />
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Remove DEMO TEST Teacher from Main KG?"
        description="The teacher will be moved to the past roster while keeping all historical observation scores intact."
        confirmLabel="Confirm removal"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          setToastMsg("DEMO TEST Teacher marked Left.");
        }}
      />

      <ToastBanner
        message={toastMsg}
        onUndo={() => setToastMsg("Reverted change cleanly.")}
        onDismiss={() => setToastMsg("")}
      />
    </div>
  );
}
