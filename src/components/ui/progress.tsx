"use client";

import * as React from "react";
import {
  CircularProgress,
  Progress as WensityProgress,
  type ProgressProps as WensityProgressProps,
} from "@/components/wensity/progress";
import { clamp } from "@/lib/utils";
import { cn } from "@/lib/utils";

export { CircularProgress };

export interface ProgressProps extends Omit<WensityProgressProps, "value" | "max"> {
  value?: number | null;
  max?: number | null;
}

export function Progress({
  value,
  max = 100,
  className,
  barClassName,
  size = "sm",
  tone = "success",
  ...props
}: ProgressProps) {
  const total = max && max > 0 ? max : 100;
  return (
    <WensityProgress
      value={value ?? 0}
      max={total}
      size={size}
      tone={tone}
      className={className}
      barClassName={cn(barClassName)}
      {...props}
    />
  );
}

export function RingProgress({
  value,
  size = 44,
  stroke = 3,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = clamp(value, 0, 100);
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--section)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (pct / 100) * c}
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
      </svg>
      <span className="absolute text-[10px] font-semibold tabular-nums">{children ?? `${Math.round(pct)}%`}</span>
    </div>
  );
}
