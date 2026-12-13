"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

const BAND_COLORS: Record<string, string> = {
  green: "#15803D",
  amber: "#C9A227",
  red: "#B42318",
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
    { key: "green", name: "Green (>=85%)", value: green },
    { key: "amber", name: "Developing (50-84%)", value: amber },
    { key: "red", name: "Red Flag (<50%)", value: red },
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
          { label: "Green (>=85%)", count: green, color: "#15803D" },
          { label: "Developing (50-84%)", count: amber, color: "#C9A227" },
          { label: "Red Flag (<50%)", count: red, color: "#B42318" },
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
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 28 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ECEDF5" vertical={false} />
          <XAxis
            dataKey="campus"
            interval={0}
            angle={-22}
            textAnchor="end"
            height={60}
            tick={{ fontSize: 10, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 11, fill: "#55536B" }}
            axisLine={false}
            tickLine={false}
            unit="%"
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
          <Bar dataKey="avgPct" name="Avg Score %" fill="#1B1361" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const SHARE_PALETTE = [
  "#1B1361",
  "#8BBD42",
  "#C9A227",
  "#2B2180",
  "#5A8D1D",
  "#7A5F0A",
  "#4338CA",
  "#0F766E",
];

/**
 * Chart 1 (Preview): Horizontal bar chart of lessons observed per campus unit (full names).
 */
export function LessonsObservedHorizontalChart({
  data,
}: {
  data: Array<{ campus: string; lessons: number; avgPct: number }>;
}) {
  const heightPx = Math.max(240, data.length * 36 + 32);
  if (data.length === 0) {
    return <p className="text-xs text-[#55536B] py-10 text-center">No observations match filter.</p>;
  }
  return (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 28, left: 6, bottom: 6 }}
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
          <Bar dataKey="lessons" name="Lessons observed" fill="#1B1361" radius={[0, 6, 6, 0]} barSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Chart 2 (Preview): Donut chart showing share of observations across campus units.
 */
export function ShareOfObservationsDonutChart({
  data,
}: {
  data: Array<{ campus: string; lessons: number }>;
}) {
  const total = data.reduce((s, d) => s + d.lessons, 0);
  const top = data.slice(0, 8);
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
              stroke="none"
            >
              {(top.length ? top : [{ campus: "No data", lessons: 1 }]).map((entry, idx) => (
                <Cell
                  key={entry.campus}
                  fill={total > 0 ? SHARE_PALETTE[idx % SHARE_PALETTE.length] : "#E4E6F0"}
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
            {total.toLocaleString("en-GB")}
          </span>
          <span className="text-[10px] font-medium text-[#55536B]">Total</span>
        </div>
      </div>

      <div className="flex-1 w-full min-w-0 space-y-2 text-[11px]">
        {top.map((item, idx) => {
          const pct = total > 0 ? Math.round((item.lessons / total) * 100) : 0;
          return (
            <div key={item.campus} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: SHARE_PALETTE[idx % SHARE_PALETTE.length] }}
                />
                <span className="truncate font-semibold text-[#18153A]">{item.campus}</span>
              </div>
              <span className="shrink-0 font-bold text-[#1B1361] tabular-nums">{pct}%</span>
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
 * Chart 4 (Preview): Horizontal bar chart of Average Score % by campus unit (full names).
 */
export function AvgScoreHorizontalChart({
  data,
}: {
  data: Array<{ campus: string; avgPct: number; lessons: number }>;
}) {
  const heightPx = Math.max(240, data.length * 36 + 32);
  if (data.length === 0) {
    return <p className="text-xs text-[#55536B] py-10 text-center">No observations match filter.</p>;
  }
  return (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 28, left: 6, bottom: 6 }}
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
                fill={entry.avgPct >= 85 ? "#8BBD42" : entry.avgPct < 75 ? "#B42318" : "#1B1361"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
