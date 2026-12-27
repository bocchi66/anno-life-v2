"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatYuan, useStatsPrivacy } from "@/features/stats/privacy-amount";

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

export function WorkbenchMonthlyOutputChart({
  data,
}: {
  data: Array<{ label: string; tasks: number; notes: number; archive: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} barCategoryGap="26%">
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis allowDecimals={false} width={28} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 12, color: "var(--muted)", paddingTop: 8 }}
        />
        <Bar dataKey="tasks" name="待办完成" stackId="out" fill="#007AFF" isAnimationActive={false} />
        <Bar dataKey="notes" name="笔记文档" stackId="out" fill="#FF9500" isAnimationActive={false} />
        <Bar
          dataKey="archive"
          name="兴趣完成"
          stackId="out"
          fill="#EC4899"
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WorkbenchModulePieChart({
  data,
}: {
  data: Array<{ name: string; value: number; color: string }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={54}
          outerRadius={84}
          paddingAngle={2}
          stroke="var(--surface)"
          strokeWidth={2}
          isAnimationActive={false}
        >
          {data.map((entry) => (
            <Cell key={entry.name} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} 次`, "记录"]} />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 11, color: "var(--muted)" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function WorkbenchFocusHealthChart({
  data,
}: {
  data: Array<{ label: string; focusHours: number; workoutHours: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id="wbFocusFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#AF52DE" stopOpacity={0.28} />
            <stop offset="100%" stopColor="#AF52DE" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="wbWorkoutFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF2D55" stopOpacity={0.24} />
            <stop offset="100%" stopColor="#FF2D55" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis width={32} {...AXIS} />
        <Tooltip {...TOOLTIP_PROPS} formatter={(value) => [`${Number(value ?? 0)} h`, "时长"]} />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 11, color: "var(--muted)", paddingTop: 6 }}
        />
        <Area
          type="monotone"
          dataKey="focusHours"
          name="专注"
          stroke="#AF52DE"
          strokeWidth={1.6}
          fill="url(#wbFocusFill)"
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="workoutHours"
          name="运动"
          stroke="#FF2D55"
          strokeWidth={1.6}
          fill="url(#wbWorkoutFill)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function WorkbenchFinanceChart({
  data,
}: {
  data: Array<{ label: string; incomeCents: number; expenseCents: number }>;
}) {
  const { hideAmounts } = useStatsPrivacy();
  const chartData = data.map((d) => ({
    label: d.label,
    income: Number((d.incomeCents / 100).toFixed(2)),
    expense: Number((d.expenseCents / 100).toFixed(2)),
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} barCategoryGap="24%">
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" {...AXIS} interval={1} />
        <YAxis
          width={hideAmounts ? 34 : 46}
          {...AXIS}
          tickFormatter={(v) => (hideAmounts ? "•••" : `¥${v}`)}
        />
        <Tooltip
          {...TOOLTIP_PROPS}
          formatter={(value, name) => [
            hideAmounts ? "¥••••" : formatYuan(Math.round(Number(value ?? 0) * 100)),
            String(name ?? ""),
          ]}
        />
        <Legend
          iconType="circle"
          iconSize={7}
          wrapperStyle={{ fontSize: 11, color: "var(--muted)", paddingTop: 6 }}
        />
        <Bar
          dataKey="income"
          name="收入"
          fill="#34C759"
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
        />
        <Bar
          dataKey="expense"
          name="支出"
          fill="#FF3B30"
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WorkbenchExpenseCategoryChart({
  data,
}: {
  data: Array<{ category: string; amountCents: number }>;
}) {
  const { hideAmounts } = useStatsPrivacy();
  const chartData = data.map((d) => ({
    category: d.category,
    amount: Number((d.amountCents / 100).toFixed(2)),
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 8 }}>
        <CartesianGrid horizontal={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis
          type="number"
          {...AXIS}
          tickFormatter={(v) => (hideAmounts ? "•••" : `¥${v}`)}
        />
        <YAxis type="category" dataKey="category" width={64} {...AXIS} />
        <Tooltip
          {...TOOLTIP_PROPS}
          formatter={(value) => [
            hideAmounts ? "¥••••" : formatYuan(Math.round(Number(value ?? 0) * 100)),
            "支出",
          ]}
        />
        <Bar dataKey="amount" fill="#10B981" radius={[0, 3, 3, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
