"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SECTION_ACCENT, CHART_COLORS } from "@/lib/media";

const AXIS = {
  stroke: "var(--line-strong)",
  tick: { fill: "var(--muted)", fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

const TOOLTIP_PROPS = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--line-strong)",
    borderRadius: 12,
    fontSize: 13,
    color: "var(--fg)",
    boxShadow: "0 12px 40px rgba(0,0,0,0.3)",
  },
  labelStyle: { color: "var(--muted)", fontSize: 11, marginBottom: 4 },
  itemStyle: { color: "var(--fg)" },
  cursor: { fill: "color-mix(in srgb, var(--fg) 5%, transparent)" },
} as const;

export function MonthlyCompletionsChart({
  data,
}: {
  data: Array<{ label: string; games: number; movies: number; anime: number; books: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis allowDecimals={false} width={24} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 12, color: "var(--muted)", paddingTop: 8 }}
        />
        <Bar dataKey="games" name="游戏" stackId="a" fill={SECTION_ACCENT.games} radius={[0, 0, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="movies" name="影视" stackId="a" fill={SECTION_ACCENT.movies} isAnimationActive={false} />
        <Bar dataKey="anime" name="动漫" stackId="a" fill={SECTION_ACCENT.anime} isAnimationActive={false} />
        <Bar dataKey="books" name="书籍" stackId="a" fill={SECTION_ACCENT.books} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ActivityChart({ data }: { data: Array<{ label: string; minutes: number; count: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.32} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis width={32} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} 分钟`, "时长"]} />
        <Area
          type="monotone"
          dataKey="minutes"
          stroke="var(--accent)"
          strokeWidth={1.5}
          fill="url(#activityFill)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function RatingDistributionChart({
  data,
}: {
  data: Array<{ label: string; value: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis allowDecimals={false} width={24} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} 个`, "数量"]} />
        <Bar dataKey="value" fill="var(--accent)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GenrePie({ data }: { data: Array<{ name: string; value: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={54}
          outerRadius={86}
          paddingAngle={2}
          stroke="var(--surface)"
          strokeWidth={2}
          isAnimationActive={false}
        >
          {data.map((entry, index) => (
            <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip {...TOOLTIP_PROPS} />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 11, color: "var(--muted)" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function DecadeChart({ data }: { data: Array<{ label: string; value: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} layout="vertical" margin={{ left: 8 }}>
        <CartesianGrid horizontal={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} {...AXIS} />
        <YAxis type="category" dataKey="label" width={44} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} 个`, "数量"]} />
        <Bar dataKey="value" fill="var(--section)" radius={[0, 3, 3, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MinutesLine({ data }: { data: Array<{ label: string; minutes: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={160}>
      <LineChart data={data}>
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis width={28} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} 分钟`, "阅读时长"]} />
        <Line type="monotone" dataKey="minutes" stroke={SECTION_ACCENT.books} strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
