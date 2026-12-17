"use client";

import { SHARE_PALETTE, scoreBandColor } from "./ui/charts";

export type ObserversPrintScope = "all" | 1 | 2 | 3 | 4;

export interface ObserversPrintCampusRow {
  campus: string;
  lessons: number;
  avgPct: number;
}

interface ObserversPrintReportProps {
  scope: ObserversPrintScope;
  campusLabel: string;
  observerLabel: string;
  rangeLabel: string;
  totalLessons: number;
  bands: { green: number; amber: number; red: number };
  campusStats: ObserversPrintCampusRow[];
  barRows?: ObserversPrintCampusRow[];
  donut2Rows?: Array<{ label: string; value: number; color?: string }>;
  donut2Total?: number;
  donut2Sublabel?: string;
  chartTitles?: {
    c1?: string;
    c2?: string;
    c3?: string;
    c4?: string;
  };
  instantNarrative: string;
  aiNarrative: string;
  captions: {
    c1: string;
    c2: string;
    c3: string;
    c4: string;
  };
}

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

/**
 * Pure vector SVG donut rendered via stroked circles so print exports stay sharp
 * at any zoom without ResizeObserver width quirks.
 */
function PrintVectorDonut({
  slices,
  centerValue,
  centerSublabel,
  sizePx,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerSublabel: string;
  sizePx: number;
}) {
  const radius = 44;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);
  const gap = nonZero.length > 1 ? 1.8 : 0;

  const segments = nonZero.reduce<
    Array<DonutSlice & { drawLen: number; offset: number }>
  >((acc, s) => {
    const rawLen = (s.value / Math.max(1, total)) * circumference;
    const drawLen = Math.max(0.5, rawLen - gap);
    const prevEnd =
      acc.length > 0
        ? acc[acc.length - 1].offset + (acc[acc.length - 1].value / Math.max(1, total)) * circumference
        : 0;
    acc.push({ ...s, drawLen, offset: prevEnd });
    return acc;
  }, []);

  return (
    <div
      className="relative shrink-0"
      style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
    >
      <svg viewBox="0 0 128 128" className="h-full w-full">
        {total === 0 ? (
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#E4E6F0"
            strokeWidth={strokeWidth}
          />
        ) : (
          <g transform="rotate(-90 64 64)">
            {segments.map((seg) => (
              <circle
                key={seg.label}
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${seg.drawLen} ${circumference}`}
                strokeDashoffset={-seg.offset}
              />
            ))}
          </g>
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <span className="font-serif text-[15px] font-bold text-[#1B1361] tabular-nums">
          {centerValue}
        </span>
        <span className="text-[8.5px] font-medium text-[#55536B]">{centerSublabel}</span>
      </div>
    </div>
  );
}

function PrintHorizontalBars({
  rows,
  mode,
  compact,
}: {
  rows: ObserversPrintCampusRow[];
  mode: "lessons" | "avgPct";
  compact: boolean;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-[10px] text-[#55536B]">
        No observations match the selected filter.
      </p>
    );
  }
  const maxLessons = Math.max(1, ...rows.map((r) => r.lessons));

  return (
    <div className={compact ? "space-y-[3px]" : "space-y-2"}>
      {rows.map((row, idx) => {
        const pctWidth =
          mode === "lessons"
            ? Math.max(2, (row.lessons / maxLessons) * 100)
            : Math.max(2, Math.min(100, row.avgPct));
        const fill =
          mode === "lessons"
            ? SHARE_PALETTE[idx % SHARE_PALETTE.length]
            : scoreBandColor(row.avgPct);
        const valueLabel = mode === "lessons" ? String(row.lessons) : `${row.avgPct}%`;

        return (
          <div key={row.campus} className="flex items-center gap-2">
            <span
              className={`shrink-0 truncate text-right font-semibold text-[#18153A] ${
                compact ? "w-[148px] text-[8.5px] leading-tight" : "w-[220px] text-xs"
              }`}
            >
              {row.campus}
            </span>
            <div className="flex flex-1 items-center gap-1.5 min-w-0">
              <div className="flex-1 bg-[#F4F5FA] rounded-r">
                <div
                  className={compact ? "h-[10px] rounded-r" : "h-[16px] rounded-r"}
                  style={{ width: `${pctWidth}%`, backgroundColor: fill }}
                />
              </div>
              <span
                className={`shrink-0 font-bold text-[#1B1361] tabular-nums ${
                  compact ? "w-[28px] text-[8.5px]" : "w-[44px] text-xs"
                }`}
              >
                {valueLabel}
              </span>
            </div>
          </div>
        );
      })}
      <div
        className={`flex items-center gap-2 text-[#55536B] tabular-nums ${
          compact ? "pt-0.5 text-[7.5px]" : "pt-1.5 text-[10px]"
        }`}
      >
        <span className={compact ? "w-[148px] shrink-0" : "w-[220px] shrink-0"} />
        <div className="flex flex-1 justify-between pr-7">
          {mode === "lessons" ? (
            <>
              <span>0</span>
              <span>{Math.round(maxLessons / 2)}</span>
              <span>{maxLessons}</span>
            </>
          ) : (
            <>
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Print-only sheet for the Observers & Campus Visual Analytics tab:
 * - scope="all": unified single-page A4 landscape 2x2 executive dashboard.
 * - scope=1|2|3|4: single-chart landscape PDF handout for the chosen card.
 */
export function ObserversPrintReport({
  scope,
  campusLabel,
  observerLabel,
  rangeLabel,
  totalLessons,
  bands,
  campusStats,
  barRows,
  donut2Rows,
  donut2Total,
  donut2Sublabel = "Total",
  chartTitles,
  instantNarrative,
  aiNarrative,
  captions,
}: ObserversPrintReportProps) {
  const isUnified = scope === "all";
  const effectiveBarRows = barRows ?? campusStats;
  const campusSlices: DonutSlice[] = donut2Rows
    ? donut2Rows.map((d, idx) => ({
        label: d.label,
        value: d.value,
        color: d.color || SHARE_PALETTE[idx % SHARE_PALETTE.length],
      }))
    : campusStats.map((c, idx) => ({
        label: c.campus,
        value: c.lessons,
        color: SHARE_PALETTE[idx % SHARE_PALETTE.length],
      }));
  const donut2Denominator = donut2Total ?? totalLessons;

  const bandSlices: DonutSlice[] = [
    { label: "Green (>= 85%)", value: bands.green, color: "#4D7C0F" },
    { label: "Amber (50–84%)", value: bands.amber, color: "#CA8A04" },
    { label: "Red (< 50%)", value: bands.red, color: "#B91C1C" },
  ];

  const t1 = chartTitles?.c1 || "1. Lessons Observed";
  const t2 = chartTitles?.c2 || "2. Share of Observations";
  const t3 = chartTitles?.c3 || "3. Score Band Distribution";
  const t4 = chartTitles?.c4 || "4. Average Score (%)";

  const singleTitles: Record<1 | 2 | 3 | 4, string> = {
    1: t1,
    2: t2,
    3: t3,
    4: t4,
  };

  const renderCard1 = (compact: boolean) => (
    <div
      className={`rounded-xl border border-[#D8DCEB] bg-white flex flex-col justify-between ${
        compact ? "p-2.5" : "p-5"
      }`}
    >
      <div>
        <h3
          className={`font-serif font-bold text-[#1B1361] ${
            compact ? "text-[11px] mb-1.5" : "text-base mb-4"
          }`}
        >
          {t1}
        </h3>
        <PrintHorizontalBars rows={effectiveBarRows} mode="lessons" compact={compact} />
      </div>
      <p
        className={`mt-1.5 rounded border-l-[3px] border-[#1B1361] bg-[#F8F9FC] text-[#374151] leading-snug ${
          compact ? "px-2 py-1 text-[8.5px]" : "px-3 py-2 text-xs mt-4"
        }`}
      >
        {captions.c1}
      </p>
    </div>
  );

  const renderCard2 = (compact: boolean) => (
    <div
      className={`rounded-xl border border-[#D8DCEB] bg-white flex flex-col justify-between ${
        compact ? "p-2.5" : "p-5"
      }`}
    >
      <div>
        <h3
          className={`font-serif font-bold text-[#1B1361] ${
            compact ? "text-[11px] mb-1.5" : "text-base mb-4"
          }`}
        >
          {t2}
        </h3>
        <div className={`flex items-center ${compact ? "gap-3" : "gap-8 justify-center py-4"}`}>
          <PrintVectorDonut
            slices={campusSlices}
            centerValue={donut2Denominator.toLocaleString("en-GB")}
            centerSublabel={donut2Sublabel}
            sizePx={compact ? 116 : 210}
          />
          <div className={`flex-1 min-w-0 ${compact ? "space-y-[2.5px]" : "space-y-2 max-w-md"}`}>
            {campusSlices.map((item) => {
              const pct =
                donut2Denominator > 0 ? Math.round((item.value / donut2Denominator) * 100) : 0;
              return (
                <div key={item.label} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`shrink-0 rounded-sm ${compact ? "h-2 w-2" : "h-3 w-3"}`}
                      style={{ backgroundColor: item.color }}
                    />
                    <span
                      className={`truncate font-semibold text-[#18153A] ${
                        compact ? "text-[8.5px] leading-tight" : "text-xs"
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 font-bold text-[#1B1361] tabular-nums ${
                      compact ? "text-[8.5px]" : "text-xs"
                    }`}
                  >
                    {item.value} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p
        className={`mt-1.5 rounded border-l-[3px] border-[#8BBD42] bg-[#F8F9FC] text-[#374151] leading-snug ${
          compact ? "px-2 py-1 text-[8.5px]" : "px-3 py-2 text-xs mt-4"
        }`}
      >
        {captions.c2}
      </p>
    </div>
  );

  const renderCard3 = (compact: boolean) => {
    const bandTotal = Math.max(1, bands.green + bands.amber + bands.red);
    return (
      <div
        className={`rounded-xl border border-[#D8DCEB] bg-white flex flex-col justify-between ${
          compact ? "p-2.5" : "p-5"
        }`}
      >
        <div>
          <h3
            className={`font-serif font-bold text-[#1B1361] ${
              compact ? "text-[11px] mb-1.5" : "text-base mb-4"
            }`}
          >
            3. Score Band Distribution
          </h3>
          <div className={`flex items-center ${compact ? "gap-4 py-2" : "gap-10 justify-center py-6"}`}>
            <PrintVectorDonut
              slices={bandSlices}
              centerValue={totalLessons.toLocaleString("en-GB")}
              centerSublabel="Total Lessons"
              sizePx={compact ? 124 : 210}
            />
            <div className={`flex-1 min-w-0 ${compact ? "space-y-2.5" : "space-y-4 max-w-sm"}`}>
              {bandSlices.map((b) => {
                const pct =
                  totalLessons > 0 ? Math.round((b.value / bandTotal) * 100) : 0;
                return (
                  <div key={b.label} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`shrink-0 rounded-sm ${compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5"}`}
                        style={{ backgroundColor: b.color }}
                      />
                      <span
                        className={`font-semibold text-[#18153A] ${
                          compact ? "text-[9.5px]" : "text-sm"
                        }`}
                      >
                        {b.label}
                      </span>
                    </div>
                    <span
                      className={`font-bold text-[#1B1361] tabular-nums ${
                        compact ? "text-[9.5px]" : "text-sm"
                      }`}
                    >
                      {b.value} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <p
          className={`mt-1.5 rounded border-l-[3px] border-[#C9A227] bg-[#F8F9FC] text-[#374151] leading-snug ${
            compact ? "px-2 py-1 text-[8.5px]" : "px-3 py-2 text-xs mt-4"
          }`}
        >
          {captions.c3}
        </p>
      </div>
    );
  };

  const renderCard4 = (compact: boolean) => (
    <div
      className={`rounded-xl border border-[#D8DCEB] bg-white flex flex-col justify-between ${
        compact ? "p-2.5" : "p-5"
      }`}
    >
      <div>
        <h3
          className={`font-serif font-bold text-[#1B1361] ${
            compact ? "text-[11px] mb-1.5" : "text-base mb-4"
          }`}
        >
          {t4}
        </h3>
        <PrintHorizontalBars rows={effectiveBarRows} mode="avgPct" compact={compact} />
      </div>
      <p
        className={`mt-1.5 rounded border-l-[3px] border-[#C9A227] bg-[#F8F9FC] text-[#374151] leading-snug ${
          compact ? "px-2 py-1 text-[8.5px]" : "px-3 py-2 text-xs mt-4"
        }`}
      >
        {captions.c4}
      </p>
    </div>
  );

  return (
    <div className="hidden print-only space-y-2">
      {/* Compact ELM Official Letterhead optimised for single-page A4 landscape */}
      <div className="border-b-2 border-[#1B1361] pb-1.5">
        <div className="flex items-center justify-between gap-4 border-b border-[#C9A227] pb-1.5">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/elm-crest.png"
              alt="ELM International Schools"
              className="h-9 w-9 rounded border border-[#E4E6F0] bg-white object-contain p-0.5"
            />
            <div>
              <p className="font-serif text-sm font-extrabold tracking-wide text-[#1B1361] uppercase leading-tight">
                ELM International Schools
              </p>
              <p className="text-[9.5px] font-semibold tracking-wider text-[#7A5F0A] uppercase">
                Quality Assurance and Standards Department
              </p>
            </div>
          </div>
          <div className="text-right text-[9.5px] font-medium text-[#374151] tabular-nums leading-tight">
            <p className="font-bold text-[#1B1361]">
              {isUnified ? "Observers & Campus Visual Analytics" : singleTitles[scope]}
            </p>
            <p>
              {campusLabel} · {observerLabel} · Range: {rangeLabel}
            </p>
          </div>
        </div>
        <p className="mt-1 text-[9.5px] leading-snug text-[#18153A]">{instantNarrative}</p>
      </div>

      {isUnified ? (
        <div className="grid grid-cols-2 gap-2.5">
          {renderCard1(true)}
          {renderCard2(true)}
          {renderCard3(true)}
          {renderCard4(true)}
        </div>
      ) : (
        <div>
          {scope === 1 ? renderCard1(false) : null}
          {scope === 2 ? renderCard2(false) : null}
          {scope === 3 ? renderCard3(false) : null}
          {scope === 4 ? renderCard4(false) : null}
        </div>
      )}

      {aiNarrative ? (
        <div className="rounded-lg border-l-[3px] border-[#1B1361] bg-[#F6F7FB] px-2.5 py-1.5 text-[9px] leading-snug text-[#1B1361]">
          <strong>AI Narrative:</strong> {aiNarrative}
        </div>
      ) : null}
    </div>
  );
}
