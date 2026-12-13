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
