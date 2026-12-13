"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import { printWithTitle, sanitizeDownloadName } from "@/lib/qa/print";
import {
  CheckCircle2,
  Download,
  GitMerge,
  Printer,
  Sparkles,
} from "lucide-react";
import {
  AvgScoreHorizontalChart,
  LessonsObservedHorizontalChart,
  ScoreBandsDonutChart,
  ShareOfObservationsDonutChart,
} from "./ui/charts";
import {
  InfoTip,
  PrintLetterhead,
  PrintOrientation,
  SkeletonCard,
  StatusBadge,
  UxErrorBanner,
} from "./ui/feedback";

interface ObserverStatRow {
  name: string;
  title: string;
  lessons: number;
  target: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
  campusesCount: number;
  teachersCount: number;
  lastDate: string;
}

interface CampusStatRow {
  campus: string;
  lessons: number;
  avgPct: number;
  green: number;
  amber: number;
  red: number;
}

export function ObserversWorkspace() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [campus, setCampus] = useState("");
  const [observer, setObserver] = useState("");

  const [canEdit, setCanEdit] = useState(false);
  const [totalLessons, setTotalLessons] = useState(0);
  const [bands, setBands] = useState({ green: 0, amber: 0, red: 0 });
  const [campusOptions, setCampusOptions] = useState<string[]>([]);
  const [observerOptions, setObserverOptions] = useState<string[]>([]);
  const [observerStats, setObserverStats] = useState<ObserverStatRow[]>([]);
  const [campusStats, setCampusStats] = useState<CampusStatRow[]>([]);
  const [suggestions, setSuggestions] = useState<Array<{ primary: string; candidate: string }>>([]);
  const [notObserved, setNotObserved] = useState<
    Array<{ name: string; campus: string | null; section: string | null }>
  >([]);

  const [aiNarrative, setAiNarrative] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const chartExportRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      if (campus) qs.set("campus", campus);
      if (observer) qs.set("observer", observer);
      const res = await fetch(`/api/people/observers?${qs.toString()}`);
      const json = (await res.json()) as {
        canEdit?: boolean;
        totalLessons?: number;
        bands?: { green: number; amber: number; red: number };
        campusOptions?: string[];
        observerOptions?: string[];
        observerStats?: ObserverStatRow[];
        campusStats?: CampusStatRow[];
        suggestions?: Array<{ primary: string; candidate: string }>;
        notObservedTeachers?: Array<{ name: string; campus: string | null; section: string | null }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load observer statistics.");
      setCanEdit(Boolean(json.canEdit));
      setTotalLessons(json.totalLessons ?? 0);
      if (json.bands) setBands(json.bands);
      setCampusOptions(json.campusOptions || []);
      setObserverOptions(json.observerOptions || []);
      setObserverStats(json.observerStats || []);
      setCampusStats(json.campusStats || []);
      setSuggestions(json.suggestions || []);
      setNotObserved(json.notObservedTeachers || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load observer statistics.");
    } finally {
      setLoading(false);
    }
  }, [from, to, campus, observer]);

  useEffect(() => {
    void load();
  }, [load]);

  // Exact figure-based instant narrative summary matching user requirement (Turn 18)
  const instantNarrative = (() => {
    if (totalLessons === 0) return "No observations match the selected date range and filters.";
    const topCampus = campusStats[0];
    const greenPct = Math.round((bands.green / totalLessons) * 100);
    return `Across ${totalLessons} lesson observation(s) (${campus || "all campuses"}, ${
      observer || "all observers"
    }), ${bands.green} (${greenPct}%) scored Green (>=85%), ${bands.amber} scored Developing (50–84%), and ${bands.red} scored Red (<50%).${
      topCampus
        ? ` Most observed campus unit: ${topCampus.campus} (${topCampus.lessons} lessons, ${topCampus.avgPct}% avg).`
        : ""
    }`;
  })();

  async function generateAiSummary() {
    setLoadingAi(true);
    setErrorMsg("");
    try {
      const promptContext = `Summarise these observer and campus analytics concisely in 2-3 sentences:\n${instantNarrative}\nCampus breakdown: ${JSON.stringify(
        campusStats.slice(0, 6)
      )}`;
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "draft_section",
          reportType: "Observer Analytics",
          promptContext,
          scrubRoster: false,
        }),
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error || "AI summary unavailable.");
      setAiNarrative(json.text);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "AI summary failed.");
    } finally {
      setLoadingAi(false);
    }
  }

  function drawChartPanelPng(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    pw: number,
    ph: number,
    chartNum: 1 | 2 | 3 | 4,
    title: string,
    caption: string
  ) {
    ctx.fillStyle = "#FAFAFD";
    ctx.fillRect(ox, oy, pw, ph);
    ctx.strokeStyle = "#E4E6F0";
    ctx.strokeRect(ox, oy, pw, ph);
    ctx.fillStyle = "#1B1361";
    ctx.font = "bold 14px Georgia, serif";
    ctx.fillText(title, ox + 16, oy + 26);

    const pal = [
      "#1B1361",
      "#2B6CB0",
      "#4D7C0F",
      "#CA8A04",
      "#B91C1C",
      "#7E22CE",
      "#0D9488",
      "#D97706",
      "#2563EB",
      "#15803D",
      "#BE185D",
      "#4338CA",
    ];
    const items = campusStats.slice(0, 12);
    if (chartNum === 1 || chartNum === 4) {
      const left = ox + 210;
      const barWMax = pw - 275;
      const maxVal = chartNum === 1 ? Math.max(1, ...items.map((x) => x.lessons)) : 100;
      items.forEach((it, idx) => {
        const y = oy + 44 + idx * 20;
        const val = chartNum === 1 ? it.lessons : it.avgPct;
        const bw = Math.max(6, Math.round((val / maxVal) * barWMax));
        ctx.fillStyle = "#18153A";
        ctx.font = "600 10px sans-serif";
        ctx.fillText(it.campus.slice(0, 30), ox + 16, y + 11);
        ctx.fillStyle =
          chartNum === 1
            ? pal[idx % pal.length]
            : it.avgPct >= 85
              ? "#4D7C0F"
              : it.avgPct < 50
                ? "#B91C1C"
                : "#CA8A04";
        ctx.fillRect(left, y, bw, 13);
        ctx.fillStyle = "#1B1361";
        ctx.font = "bold 10px sans-serif";
        ctx.fillText(chartNum === 1 ? String(val) : `${val}%`, left + bw + 6, y + 11);
      });
    } else if (chartNum === 2) {
      const tot = items.reduce((s, x) => s + x.lessons, 0) || 1;
      let ang = -Math.PI / 2;
      const cx = ox + 105;
      const cy = oy + 150;
      items.forEach((it, i) => {
        const sl = (it.lessons / tot) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 78, ang, ang + sl);
        ctx.closePath();
        ctx.fillStyle = pal[i % pal.length];
        ctx.fill();
        ang += sl;
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#1B1361";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText(String(totalLessons), cx - 12, cy + 6);
      items.forEach((it, i) => {
        const ly = oy + 42 + i * 20;
        ctx.fillStyle = pal[i % pal.length];
        ctx.fillRect(ox + 210, ly, 10, 10);
        ctx.fillStyle = "#18153A";
        ctx.font = "600 10px sans-serif";
        ctx.fillText(
          `${it.campus.slice(0, 26)} — ${it.lessons} (${Math.round((it.lessons / tot) * 100)}%)`,
          ox + 226,
          ly + 9
        );
      });
    } else {
      const bandItems = [
        { lbl: "Green (>= 85%)", val: bands.green, col: "#4D7C0F" },
        { lbl: "Amber (50–84%)", val: bands.amber, col: "#CA8A04" },
        { lbl: "Red (< 50%)", val: bands.red, col: "#B91C1C" },
      ];
      const totB = Math.max(1, bands.green + bands.amber + bands.red);
      let ang = -Math.PI / 2;
      const cx = ox + 110;
      const cy = oy + 155;
      bandItems.forEach((b) => {
        const sl = (b.val / totB) * Math.PI * 2;
        if (sl <= 0) return;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 76, ang, ang + sl);
        ctx.closePath();
        ctx.fillStyle = b.col;
        ctx.fill();
        ang += sl;
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#1B1361";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText(String(bands.green + bands.amber + bands.red), cx - 12, cy + 6);
      bandItems.forEach((b, i) => {
        const ly = oy + 100 + i * 32;
        ctx.fillStyle = b.col;
        ctx.fillRect(ox + 220, ly, 12, 12);
        ctx.fillStyle = "#18153A";
        ctx.font = "600 11px sans-serif";
        ctx.fillText(`${b.lbl}: ${b.val} (${Math.round((b.val / totB) * 100)}%)`, ox + 240, ly + 10);
      });
    }

    ctx.fillStyle = "#374151";
    ctx.font = "11px sans-serif";
    ctx.fillText(caption.slice(0, 82), ox + 16, oy + ph - 16);
  }

  function downloadSinglePng(chartNum: 1 | 2 | 3 | 4, title: string, caption: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawChartPanelPng(ctx, 16, 16, 608, 328, chartNum, title, caption);
    const link = document.createElement("a");
    link.download = `${sanitizeDownloadName(`ELM_QA_Observer_Chart_${chartNum}_${campus || "All_Campuses"}`)}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  function downloadCombinedPng() {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 860;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1B1361";
    ctx.fillRect(0, 0, canvas.width, 64);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 20px Georgia, serif";
    ctx.fillText(
      `ELM QUASO · Observer & Campus Analytics (${campus || "All Campuses"})`,
      24,
      40
    );
    ctx.fillStyle = "#18153A";
    ctx.font = "13px sans-serif";
    ctx.fillText(instantNarrative.slice(0, 140), 24, 92);
    if (instantNarrative.length > 140) ctx.fillText(instantNarrative.slice(140, 280), 24, 112);

    const cap1 = campusStats[0]
      ? `${totalLessons} lessons observed across ${campusStats.length} units. Leader: ${campusStats[0].campus} (${campusStats[0].lessons}).`
      : "No matching data.";
    const cap2 = campusStats[0]
      ? `${campusStats[0].campus} accounts for ${Math.round((campusStats[0].lessons / Math.max(1, totalLessons)) * 100)}% of observations (${campusStats[0].lessons} of ${totalLessons}).`
      : "No matching data.";
    const cap3 = `Band totals: ${bands.green} Green (>= 85%), ${bands.amber} Amber (50–84%), ${bands.red} Red (< 50%).`;
    const best = [...campusStats].sort((a, b) => b.avgPct - a.avgPct)[0];
    const cap4 = best
      ? `Highest mean score: ${best.campus} (${best.avgPct}%). Green = >= 85%, Amber = 50–84%, Red = < 50%.`
      : "No matching data.";

    drawChartPanelPng(ctx, 24, 132, 604, 330, 1, "1. Lessons Observed", cap1);
    drawChartPanelPng(ctx, 652, 132, 604, 330, 2, "2. Share of Observations", cap2);
    drawChartPanelPng(ctx, 24, 482, 604, 330, 3, "3. Score Band Distribution", cap3);
    drawChartPanelPng(ctx, 652, 482, 604, 330, 4, "4. Average Score (%)", cap4);

    if (aiNarrative) {
      ctx.fillStyle = "#1B1361";
      ctx.font = "italic 12px sans-serif";
      ctx.fillText(`AI Summary: ${aiNarrative.slice(0, 145)}`, 24, 840);
    }

    const link = document.createElement("a");
    link.download = `${sanitizeDownloadName(`ELM_QA_Observers_All_Charts_${campus || "All_Campuses"}`)}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function mergeSpelling(keepName: string, mergeAliasName: string) {
    setErrorMsg("");
    setNotice("");
    const res = await fetch("/api/people/observers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "merge", keepName, mergeAliasName }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    if (!res.ok) {
      setErrorMsg(json.error || "Could not merge observer spelling.");
      return;
    }
    setNotice(json.message || "Observer merged.");
    await load();
  }

  const observersPdfName = `ELM_QA_Observers_Analytics_${campus || "All_Campuses"}${
    from ? `_${formatDateDMY(from)}` : ""
  }`;

  return (
    <div className="space-y-6">
      <PrintOrientation orientation="landscape" />
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Observers &amp; visual charts
            </h1>
            <InfoTip text="Filter by campus unit (with New Hargeisa sections split) or observer, export combined PNG or A4 PDF with exact figure narratives, and merge duplicate observer spellings." />
          </div>
          <p className="text-sm text-[#55536B]">
            Observation volume, score bands, campus coverage, and unobserved teachers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadCombinedPng}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Download PNG
          </button>
          <button
            type="button"
            onClick={() => printWithTitle(observersPdfName, "landscape")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-sm grid gap-3 sm:grid-cols-4 text-xs">
        <label className="space-y-1 font-semibold">
          From date
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
          />
        </label>
        <label className="space-y-1 font-semibold">
          To date
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-full rounded-xl border border-[#D4D6E4] px-3 py-1.5 font-normal"
          />
        </label>
        <label className="space-y-1 font-semibold">
          Campus unit
          <select
            value={campus}
            onChange={(e) => setCampus(e.target.value)}
            className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-normal"
          >
            <option value="">All campuses</option>
            {campusOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 font-semibold">
          Observer
          <select
            value={observer}
            onChange={(e) => setObserver(e.target.value)}
            className="w-full rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 font-normal"
          >
            <option value="">All observers</option>
            {observerOptions.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? <UxErrorBanner title="Observer analytics error." reason={errorMsg} /> : null}

      <PrintLetterhead
        title="Observers & Campus Analytics Report"
        subtitle={`${campus || "All campuses"} · ${observer || "All observers"}`}
        meta={`Range: ${from ? formatDateDMY(from) : "All dates"} – ${to ? formatDateDMY(to) : "Present"}`}
      />

      {loading ? (
        <SkeletonCard rows={6} />
      ) : (
        <div ref={chartExportRef} className="space-y-6">
          {/* Narrative Explanation Card (rendered on screen & in Print PDF) */}
          <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Chart explanation &amp; figures summary
              </h2>
              <button
                type="button"
                disabled={loadingAi}
                onClick={() => void generateAiSummary()}
                className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-1.5 text-xs font-bold text-[#1B1361]"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                {loadingAi ? "Generating AI..." : "Generate AI narrative"}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#18153A]">{instantNarrative}</p>
            {aiNarrative ? (
              <p className="rounded-xl bg-[#F6F7FB] p-3 text-xs leading-relaxed text-[#1B1361]">
                <strong>AI Narrative:</strong> {aiNarrative}
              </p>
            ) : null}
          </div>

          {(() => {
            const cap1 = campusStats[0]
              ? `${totalLessons} lessons observed across ${campusStats.length} units. Leader: ${campusStats[0].campus} (${campusStats[0].lessons}).`
              : "No matching observations for the current filter.";
            const cap2 = campusStats[0]
              ? `${campusStats[0].campus} accounts for ${Math.round((campusStats[0].lessons / Math.max(1, totalLessons)) * 100)}% of observations (${campusStats[0].lessons} of ${totalLessons}).`
              : "No matching observations for the current filter.";
            const cap3 = `Band totals: ${bands.green} Green (>= 85%), ${bands.amber} Amber (50–84%), ${bands.red} Red (< 50%).`;
            const best = [...campusStats].sort((a, b) => b.avgPct - a.avgPct)[0];
            const cap4 = best
              ? `Highest mean score: ${best.campus} (${best.avgPct}%). Green = >= 85%, Amber = 50–84%, Red = < 50%.`
              : "No matching observations for the current filter.";

            return (
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Chart 1: Lessons Observed (Horizontal) */}
                <div className="print-avoid-break rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                      1. Lessons Observed
                    </h2>
                    <div className="no-print flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => downloadSinglePng(1, "1. Lessons Observed", cap1)}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => printWithTitle(observersPdfName, "landscape")}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                  <LessonsObservedHorizontalChart data={campusStats} />
                  <p className="rounded-lg border-l-4 border-[#1B1361] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                    {cap1}
                  </p>
                </div>

                {/* Chart 2: Share of Observations (Donut) */}
                <div className="print-avoid-break rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                      2. Share of Observations
                    </h2>
                    <div className="no-print flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => downloadSinglePng(2, "2. Share of Observations", cap2)}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => printWithTitle(observersPdfName, "landscape")}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                  <ShareOfObservationsDonutChart data={campusStats} />
                  <p className="rounded-lg border-l-4 border-[#8BBD42] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                    {cap2}
                  </p>
                </div>

                {/* Chart 3: Score Band Distribution (Columns) */}
                <div className="print-avoid-break rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                      3. Score Band Distribution
                    </h2>
                    <div className="no-print flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => downloadSinglePng(3, "3. Score Band Distribution", cap3)}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => printWithTitle(observersPdfName, "landscape")}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                  <ScoreBandsDonutChart green={bands.green} amber={bands.amber} red={bands.red} />
                  <p className="rounded-lg border-l-4 border-[#C9A227] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                    {cap3}
                  </p>
                </div>

                {/* Chart 4: Average Score % (Horizontal) */}
                <div className="print-avoid-break rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-sm font-bold text-[#1B1361]">
                      4. Average Score (%)
                    </h2>
                    <div className="no-print flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => downloadSinglePng(4, "4. Average Score (%)", cap4)}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => printWithTitle(observersPdfName, "landscape")}
                        className="rounded-full border border-[#D4D6E4] bg-white px-2.5 py-0.5 font-bold text-[#1B1361] hover:bg-[#EEEDF7]"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                  <AvgScoreHorizontalChart data={campusStats} />
                  <p className="rounded-lg border-l-4 border-[#1B1361] bg-[#FAFAFD] px-3 py-2 text-[11px] leading-relaxed text-[#374151]">
                    {cap4}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* Fuzzy Spelling Merge Suggestions (HOD only) */}
          {canEdit && suggestions.length > 0 ? (
            <div className="no-print rounded-2xl border border-[#F3D9A6] bg-[#FDF9EE] p-5 space-y-3 text-xs">
              <h3 className="font-serif text-sm font-bold text-[#8A5300] flex items-center gap-1.5">
                <GitMerge className="h-4 w-4" strokeWidth={1.75} />
                Suggested duplicate observer spellings ({suggestions.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {suggestions.slice(0, 6).map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void mergeSpelling(s.primary, s.candidate)}
                    className="rounded-xl border border-[#EBDDA8] bg-white px-3 py-1.5 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                  >
                    Merge &ldquo;{s.candidate}&rdquo; → &ldquo;{s.primary}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Observer Leaderboard Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#EEEDF7] text-[#1B1361]">
                <tr>
                  <th className="p-3 text-left">Observer</th>
                  <th className="p-3 text-right">Observed</th>
                  <th className="p-3 text-right">Avg %</th>
                  <th className="p-3 text-center">Bands (G / A / R)</th>
                  <th className="p-3 text-right">Teachers</th>
                  <th className="p-3 text-right">Last observation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E6F0]">
                {observerStats.map((o) => (
                  <tr key={o.name} className="hover:bg-[#F6F7FB]">
                    <td className="p-3">
                      <p className="font-semibold text-[#18153A]">{o.name}</p>
                      <p className="text-[11px] text-[#55536B]">{o.title || "Observer"}</p>
                    </td>
                    <td className="p-3 text-right font-bold tabular-nums">{o.lessons}</td>
                    <td className="p-3 text-right tabular-nums">
                      <StatusBadge
                        label={`${o.avgPct}%`}
                        tone={o.avgPct >= 85 ? "green" : o.avgPct < 50 ? "red" : "amber"}
                      />
                    </td>
                    <td className="p-3 text-center tabular-nums">
                      <span className="text-[#15803D] font-semibold">{o.green}</span> /{" "}
                      <span className="text-[#8A5300] font-semibold">{o.amber}</span> /{" "}
                      <span className="text-[#B42318] font-semibold">{o.red}</span>
                    </td>
                    <td className="p-3 text-right tabular-nums">{o.teachersCount}</td>
                    <td className="p-3 text-right tabular-nums text-[#55536B]">
                      {formatDateDMY(o.lastDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {notObserved.length > 0 ? (
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-5 shadow-sm space-y-2 text-xs">
              <h3 className="font-serif text-sm font-bold text-[#1B1361]">
                Active teachers not yet observed in this filter ({notObserved.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {notObserved.map((t, idx) => (
                  <span key={idx} className="rounded-full bg-[#F6F7FB] border border-[#E4E6F0] px-2.5 py-1 text-[11px]">
                    {t.name} ({t.campus || "Unassigned"})
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
