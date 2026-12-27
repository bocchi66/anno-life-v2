"use client";

import * as React from "react";
import {
  CircularProgress,
  Progress as WensityProgress,
  type ProgressProps as WensityProgressProps,
} from "@/components/wensity/progress";
import { RingProgress } from "@/components/ui/ring-progress";
import { cn } from "@/lib/utils";

export { CircularProgress, RingProgress };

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
