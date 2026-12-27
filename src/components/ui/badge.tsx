"use client";

import * as React from "react";
import {
  Badge as WensityBadge,
  type BadgeProps as WensityBadgeProps,
  type BadgeVariant as WensityBadgeVariant,
} from "@/components/wensity/badge";
import { cn } from "@/lib/utils";

/**
 * Project Badge built on Wensity UI's Badge.
 * Keeps Anon Life's `variant` names while also supporting Wensity's status/count options.
 */
export type BadgeVariant = "default" | "section" | "muted" | "outline" | "gold";

const VARIANT_MAP: Record<BadgeVariant, { variant: WensityBadgeVariant; className?: string }> = {
  default: { variant: "neutral" },
  section: { variant: "neutral", className: "wensity-badge--section" },
  muted: { variant: "neutral", className: "text-[var(--muted)]" },
  outline: { variant: "outline" },
  gold: { variant: "warning" },
};

export interface BadgeProps extends Omit<WensityBadgeProps, "variant"> {
  variant?: BadgeVariant;
  tone?: WensityBadgeVariant;
}

export function Badge({
  variant = "default",
  tone,
  size = "sm",
  className,
  ...props
}: BadgeProps) {
  const mapped = VARIANT_MAP[variant] ?? VARIANT_MAP.default;
  return (
    <WensityBadge
      variant={tone ?? mapped.variant}
      size={size}
      className={cn(mapped.className, className)}
      {...props}
    />
  );
}
