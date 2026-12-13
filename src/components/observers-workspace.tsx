"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  GitMerge,
  Printer,
  Sparkles,
} from "lucide-react";
import { CampusBarChart, ScoreBandsDonutChart } from "./ui/charts";
import { InfoTip, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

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

  function downloadCombinedPng() {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 680;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1B1361";
    ctx.fillRect(0, 0, canvas.width, 64);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 22px Georgia, serif";
    ctx.fillText(
      `ELM QUASO · Observer & Campus Analytics (${campus || "All Campuses"})`,
      28,
      40
    );
    ctx.fillStyle = "#18153A";
    ctx.font = "15px sans-serif";
    ctx.fillText(instantNarrative.slice(0, 115), 28, 102);
    if (instantNarrative.length > 115) ctx.fillText(instantNarrative.slice(115, 230), 28, 124);

    // Draw campus horizontal bars cleanly onto PNG
    campusStats.slice(0, 10).forEach((c, idx) => {
      const y = 165 + idx * 46;
      ctx.fillStyle = "#18153A";
      ctx.font = "13px sans-serif";
      ctx.fillText(c.campus, 28, y + 18);
      ctx.fillStyle = "#EEEDF7";
      ctx.fillRect(320, y, 520, 26);
      ctx.fillStyle = c.avgPct >= 85 ? "#15803D" : c.avgPct < 50 ? "#B42318" : "#1B1361";
      ctx.fillRect(320, y, Math.round((c.avgPct / 100) * 520), 26);
      ctx.fillStyle = "#1B1361";
      ctx.font = "bold 13px sans-serif";
      ctx.fillText(`${c.avgPct}% (${c.lessons} obs)`, 855, y + 18);
    });

    const link = document.createElement("a");
    link.download = `elm_observers_${campus || "all"}.png`;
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

  return (
    <div className="space-y-6">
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
            onClick={() => window.print()}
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

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Average score % by campus unit
              </h2>
              <CampusBarChart data={campusStats} />
            </div>
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-3">
              <h2 className="font-serif text-base font-bold text-[#1B1361]">
                Score bands share
              </h2>
              <ScoreBandsDonutChart green={bands.green} amber={bands.amber} red={bands.red} />
            </div>
          </div>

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
                    <td className="p-3 text-right tabular-nums text-[#55536B]">{o.lastDate}</td>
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
