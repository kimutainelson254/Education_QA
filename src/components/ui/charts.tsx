"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SHARE_PALETTE, scoreBandColor } from "@/lib/qa/chart-colors";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function ScoreTrendAreaChart({
  data,
  metric = "avgPct",
}: {
  data: Array<{ label: string; avgPct: number; lessons: number }>;
  metric?: "avgPct" | "lessons";
}) {
  const isScore = metric === "avgPct";
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="elmGoldGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#C9A227" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#C9A227" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={isScore ? [0, 100] : [0, "auto"]}
            tick={{ fontSize: 11, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
            unit={isScore ? "%" : ""}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1B1361",
              border: "none",
              borderRadius: "12px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
            itemStyle={{ color: "#F6E4A7" }}
          />
          <Area
            type="monotone"
            dataKey={metric}
            name={isScore ? "Average Score" : "Lessons Observed"}
            stroke="#C9A227"
            strokeWidth={2.5}
            fill="url(#elmGoldGrad)"
            activeDot={{ r: 5, fill: "#1B1361", stroke: "#C9A227", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Dark-navy hero trend curve rendered inside the Overview primary card.
 */
export function HeroTrendAreaChart({
  data,
  metric = "avgPct",
}: {
  data: Array<{ label: string; avgPct: number; lessons: number }>;
  metric?: "avgPct" | "lessons";
}) {
  const isScore = metric === "avgPct";
  return (
    <div className="h-36 sm:h-40 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="elmHeroLimeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#9EE052" stopOpacity={0.42} />
              <stop offset="95%" stopColor="#9EE052" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.10)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "#C9C4EE" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={isScore ? [0, 100] : [0, "auto"]}
            tick={{ fontSize: 10, fill: "#C9C4EE" }}
            axisLine={false}
            tickLine={false}
            unit={isScore ? "%" : ""}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0F0A38",
              border: "1px solid rgba(201,162,39,0.45)",
              borderRadius: "12px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
            itemStyle={{ color: "#9EE052" }}
            labelStyle={{ color: "#F6E4A7", fontWeight: 700 }}
          />
          <Area
            type="monotone"
            dataKey={metric}
            name={isScore ? "Average Score" : "Lessons Observed"}
            stroke="#9EE052"
            strokeWidth={2.75}
            fill="url(#elmHeroLimeGrad)"
            dot={{ r: 3, fill: "#C9A227", strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "#9EE052", stroke: "#1B1361", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Horizontal-name vertical bar comparison with previous/next controls and range slider
 * so long campus lists stay horizontal, spaced cleanly and never clipped or rotated.
 */
export function CampusSliderChart({
  data,
  metric = "avgPct",
}: {
  data: Array<{
    campus: string;
    avgPct: number;
    lessons: number;
    redFlags?: number;
    teachersObserved?: number;
  }>;
  metric?: "avgPct" | "lessons";
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollPct, setScrollPct] = useState(0);

  if (data.length === 0) return null;

  const isScore = metric === "avgPct";
  const maxVal = isScore ? 100 : Math.max(1, ...data.map((d) => d.lessons));
  const needsScroll = data.length > 6;

  function syncScrollPct() {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) {
      setScrollPct(0);
      return;
    }
    setScrollPct(Math.round((el.scrollLeft / maxScroll) * 100));
  }

  function nudge(dir: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 310, behavior: "smooth" });
  }

  function scrubTo(pct: number) {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    el.scrollLeft = (pct / 100) * Math.max(0, maxScroll);
    setScrollPct(pct);
  }

  function barColors(c: { avgPct: number }, idx: number): {
    barClass: string;
    pillClass: string;
  } {
    if (!isScore) {
      return idx === 0
        ? {
            barClass: "bg-gradient-to-b from-[#8BBD42] to-[#6FA02A]",
            pillClass: "bg-[#EEF6E2] text-[#24400A]",
          }
        : {
            barClass: "bg-gradient-to-b from-[#1B1361] to-[#43389E]",
            pillClass: "bg-[#EEEDF7] text-[#1B1361]",
          };
    }
    if (c.avgPct >= 85) {
      return {
        barClass: "bg-gradient-to-b from-[#8BBD42] to-[#6FA02A]",
        pillClass: "bg-[#EEF6E2] text-[#24400A]",
      };
    }
    if (c.avgPct < 50) {
      return {
        barClass: "bg-gradient-to-b from-[#C44536] to-[#9F2E22]",
        pillClass: "bg-[#FDECEA] text-[#B42318]",
      };
    }
    if (idx === 0 || c.avgPct >= 78) {
      return {
        barClass: "bg-gradient-to-b from-[#1B1361] to-[#43389E] border-t-2 border-[#C9A227]",
        pillClass: "bg-[#EEEDF7] text-[#1B1361]",
      };
    }
    return {
      barClass: "bg-gradient-to-b from-[#332B82] to-[#6259B3]",
      pillClass: "bg-[#F1F0FA] text-[#1B1361]",
    };
  }

  return (
    <div className="space-y-3">
      {/* Legend */}
      {isScore ? (
        <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-[#55536B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#8BBD42]" aria-hidden="true" />
            Green (&ge;85% target)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1B1361]" aria-hidden="true" />
            Developing (50–84%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#C44536]" aria-hidden="true" />
            Red Flag (&lt;50%)
          </span>
        </div>
      ) : null}

      {/* Chart Area with Fixed Y-Axis + Hidden Native Scrollbar */}
      <div className="flex items-stretch gap-2">
        <div
          aria-hidden="true"
          className="hidden sm:flex flex-col justify-between pb-[52px] pt-6 text-right text-[10px] font-semibold text-[#6E6B85] tabular-nums w-9 shrink-0 select-none"
        >
          <span>{isScore ? "100%" : maxVal}</span>
          <span>{isScore ? "85%" : Math.round(maxVal * 0.66)}</span>
          <span>{isScore ? "50%" : Math.round(maxVal * 0.33)}</span>
          <span>{isScore ? "0%" : "0"}</span>
        </div>

        <div
          ref={scrollerRef}
          onScroll={syncScrollPct}
          className="flex-1 overflow-x-auto scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="relative">
            {/* Reference Gridlines spanning visible/scrollable plot area (h-40 plot zone) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-6 h-40"
            >
              <div className="absolute inset-x-0 top-0 border-t border-[#F0F1F7]" />
              {isScore ? (
                <div
                  className="absolute inset-x-0 border-t border-dashed border-[#8BBD42]/70"
                  style={{ top: "15%" }}
                />
              ) : null}
              <div
                className="absolute inset-x-0 border-t border-dashed border-[#E4E6F0]"
                style={{ top: "50%" }}
              />
              <div className="absolute inset-x-0 bottom-0 border-t border-[#D4D6E4]" />
            </div>

            <div
              className={`relative z-10 flex items-end gap-2 ${
                needsScroll ? "w-max min-w-full" : "grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6"
              }`}
            >
              {data.map((c, idx) => {
                const val = isScore ? c.avgPct : c.lessons;
                const heightPct = Math.max(4, Math.min(100, Math.round((val / maxVal) * 100)));
                const { barClass, pillClass } = barColors(c, idx);
                const barTitle = `${c.campus}: ${c.avgPct}% avg across ${c.lessons} lessons (${c.teachersObserved ?? 0} teachers)`;
                return (
                  <div
                    key={c.campus}
                    title={barTitle}
                    className={`flex flex-col items-center ${
                      needsScroll ? "w-[104px] shrink-0" : "w-full"
                    }`}
                  >
                    <span
                      className={`mb-1 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${pillClass}`}
                    >
                      {isScore ? `${c.avgPct}%` : `${c.lessons}`}
                    </span>
                    <div className="h-40 w-full flex items-end justify-center">
                      <div
                        className={`w-8 sm:w-9 rounded-t-lg transition-[height] duration-300 ${barClass}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-col items-center text-center px-1 min-h-[44px]">
                      <span className="text-[11px] font-semibold leading-tight text-[#18153A] break-words">
                        {c.campus}
                      </span>
                      <span className="mt-0.5 text-[10px] font-medium text-[#6E6B85] tabular-nums">
                        {isScore ? `${c.lessons} obs` : `${c.avgPct}% avg`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {needsScroll ? (
        <div className="flex items-center gap-3 pt-2 border-t border-[#F0F1F7]">
          <button
            type="button"
            aria-label="Scroll campuses left"
            onClick={() => nudge(-1)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#D4D6E4] bg-white text-[#1B1361] hover:bg-[#EEEDF7] focus-visible:outline-2 focus-visible:outline-[#C9A227]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={scrollPct}
            aria-label="Slide across campus bars"
            onChange={(e) => scrubTo(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-[#1B1361]"
          />
          <button
            type="button"
            aria-label="Scroll campuses right"
            onClick={() => nudge(1)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#D4D6E4] bg-white text-[#1B1361] hover:bg-[#EEEDF7] focus-visible:outline-2 focus-visible:outline-[#C9A227]"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </button>
          <span className="text-[11px] font-medium text-[#55536B] tabular-nums shrink-0">
            {data.length} units
          </span>
        </div>
      ) : null}
    </div>
  );
}

const BAND_COLORS: Record<string, string> = {
  green: "#4D7C0F",
  amber: "#CA8A04",
  red: "#B91C1C",
};

export function ScoreBandsDonutChart({
  green,
  amber,
  red,
}: {
  green: number;
  amber: number;
  red: number;
}) {
  const total = green + amber + red;
  const chartData = [
    { key: "green", name: "Green (>= 85%)", value: green },
    { key: "amber", name: "Amber (50–84%)", value: amber },
    { key: "red", name: "Red (< 50%)", value: red },
  ].filter((d) => d.value > 0);

  const safeData =
    chartData.length > 0
      ? chartData
      : [{ key: "empty", name: "No observations yet", value: 1 }];

  return (
    <div className="flex flex-col 2xl:flex-row items-center gap-4">
      <div className="relative h-48 w-48 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={safeData}
              dataKey="value"
              nameKey="name"
              innerRadius={56}
              outerRadius={80}
              paddingAngle={total > 0 ? 3 : 0}
              stroke="none"
            >
              {safeData.map((entry) => (
                <Cell
                  key={entry.key}
                  fill={BAND_COLORS[entry.key] || "#E4E6F0"}
                />
              ))}
            </Pie>
            {total > 0 ? (
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1B1361",
                  border: "none",
                  borderRadius: "10px",
                  color: "#FFFFFF",
                  fontSize: "12px",
                }}
              />
            ) : null}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-serif text-2xl font-bold text-[#1B1361] tabular-nums">
            {total.toLocaleString("en-GB")}
          </span>
          <span className="text-[11px] font-medium text-[#55536B]">Total Lessons</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5 text-xs">
        {[
          { label: "Green (>= 85%)", count: green, color: "#4D7C0F" },
          { label: "Amber (50–84%)", count: amber, color: "#CA8A04" },
          { label: "Red (< 50%)", count: red, color: "#B91C1C" },
        ].map((row) => {
          const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
          return (
            <div key={row.label} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: row.color }}
                />
                <span className="font-medium text-[#18153A]">{row.label}</span>
              </div>
              <span className="font-semibold text-[#1B1361] tabular-nums">
                {row.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CampusBarChart({
  data,
}: {
  data: Array<{ campus: string; avgPct: number; lessons: number }>;
}) {
  const heightPx = Math.max(260, data.length * 32 + 24);
  return (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 44, left: 6, bottom: 6 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            unit="%"
            tick={{ fontSize: 10, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="campus"
            width={195}
            interval={0}
            tick={{ fontSize: 11, fill: "#18153A", fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1B1361",
              border: "none",
              borderRadius: "10px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="avgPct" name="Avg Score %" fill="#1B1361" radius={[0, 6, 6, 0]} barSize={18}>
            <LabelList
              dataKey="avgPct"
              position="right"
              formatter={(v) => `${v}%`}
              style={{ fontSize: 11, fontWeight: 700, fill: "#1B1361" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export { SHARE_PALETTE, scoreBandColor };

/**
 * Chart 1: Horizontal bar chart of lessons observed per campus unit (distinct matching campus colours).
 */
export function LessonsObservedHorizontalChart({
  data,
}: {
  data: Array<{ campus: string; lessons: number; avgPct: number }>;
}) {
  const heightPx = Math.max(260, data.length * 34 + 28);
  if (data.length === 0) {
    return <p className="text-xs text-[#55536B] py-10 text-center">No observations match filter.</p>;
  }
  return (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 38, left: 6, bottom: 6 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 10, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="campus"
            width={200}
            interval={0}
            tick={{ fontSize: 11, fill: "#18153A", fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1B1361",
              border: "none",
              borderRadius: "10px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="lessons" name="Lessons observed" radius={[0, 6, 6, 0]} barSize={18}>
            {data.map((entry, idx) => (
              <Cell key={entry.campus} fill={SHARE_PALETTE[idx % SHARE_PALETTE.length]} />
            ))}
            <LabelList
              dataKey="lessons"
              position="right"
              style={{ fontSize: 11, fontWeight: 700, fill: "#18153A" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Chart 2: Donut chart showing share of observations across campus units (matching campus palette).
 */
export function ShareOfObservationsDonutChart({
  data,
  centerSublabel = "Total",
  centerValue,
}: {
  data: Array<{ campus: string; lessons: number; color?: string }>;
  centerSublabel?: string;
  centerValue?: number;
}) {
  const total = data.reduce((s, d) => s + d.lessons, 0);
  const displayTotal = centerValue ?? total;
  const top = data.slice(0, 12);
  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative h-52 w-52 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={top.length ? top : [{ campus: "No data", lessons: 1 }]}
              dataKey="lessons"
              nameKey="campus"
              innerRadius={52}
              outerRadius={84}
              paddingAngle={total > 0 ? 2 : 0}
              stroke="#FFFFFF"
              strokeWidth={1.5}
            >
              {(top.length ? top : [{ campus: "No data", lessons: 1 }]).map((entry, idx) => (
                <Cell
                  key={entry.campus}
                  fill={
                    total > 0
                      ? entry.color || SHARE_PALETTE[idx % SHARE_PALETTE.length]
                      : "#E4E6F0"
                  }
                />
              ))}
            </Pie>
            {total > 0 ? (
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1B1361",
                  border: "none",
                  borderRadius: "10px",
                  color: "#FFFFFF",
                  fontSize: "12px",
                }}
              />
            ) : null}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-serif text-xl font-bold text-[#1B1361] tabular-nums">
            {displayTotal.toLocaleString("en-GB")}
          </span>
          <span className="text-[10px] font-medium text-[#55536B]">{centerSublabel}</span>
        </div>
      </div>

      <div className="flex-1 w-full min-w-0 space-y-1.5 text-[11px]">
        {top.map((item, idx) => {
          const pct = total > 0 ? Math.round((item.lessons / total) * 100) : 0;
          return (
            <div key={item.campus} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: item.color || SHARE_PALETTE[idx % SHARE_PALETTE.length] }}
                />
                <span className="truncate font-semibold text-[#18153A]">{item.campus}</span>
              </div>
              <span className="shrink-0 font-bold text-[#1B1361] tabular-nums">
                {item.lessons} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Chart 3 (Preview): Vertical column distribution for Green / Developing / Red bands.
 */
export function ScoreBandsColumnChart({
  green,
  amber,
  red,
}: {
  green: number;
  amber: number;
  red: number;
}) {
  const bandRows = [
    { label: "Green (≥85%)", count: green, fill: "#8BBD42" },
    { label: "Developing (50–84%)", count: amber, fill: "#C9A227" },
    { label: "Red (<50%)", count: red, fill: "#B42318" },
  ];
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={bandRows} margin={{ top: 12, right: 16, left: -12, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#18153A", fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1B1361",
              border: "none",
              borderRadius: "10px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="count" name="Observations" radius={[8, 8, 0, 0]} barSize={64}>
            {bandRows.map((b) => (
              <Cell key={b.label} fill={b.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Chart 4: Horizontal bar chart of Average Score % by campus unit
 * Colour bands: Green (>= 85%), Amber (50–84%), Red (< 50%).
 */
export function AvgScoreHorizontalChart({
  data,
}: {
  data: Array<{ campus: string; avgPct: number; lessons: number }>;
}) {
  const heightPx = Math.max(260, data.length * 34 + 28);
  if (data.length === 0) {
    return <p className="text-xs text-[#55536B] py-10 text-center">No observations match filter.</p>;
  }
  return (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 44, left: 6, bottom: 6 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            unit="%"
            tick={{ fontSize: 10, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="campus"
            width={200}
            interval={0}
            tick={{ fontSize: 11, fill: "#18153A", fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1B1361",
              border: "none",
              borderRadius: "10px",
              color: "#FFFFFF",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="avgPct" name="Avg Score %" radius={[0, 6, 6, 0]} barSize={18}>
            {data.map((entry) => (
              <Cell
                key={entry.campus}
                fill={scoreBandColor(entry.avgPct)}
              />
            ))}
            <LabelList
              dataKey="avgPct"
              position="right"
              formatter={(v) => `${v}%`}
              style={{ fontSize: 11, fontWeight: 700, fill: "#18153A" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
