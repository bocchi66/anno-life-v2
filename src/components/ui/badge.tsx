"use client";

import * as React from "react";
import {
  Badge as AffectBadge,
  type BadgeProps as AffectBadgeProps,
  type BadgeTone,
} from "@/components/affectui/badge";
import { cn } from "@/lib/utils";

/** Project badge built on affectUI's Badge, keeping the app's variant names. */
export type BadgeVariant = "default" | "section" | "muted" | "outline" | "gold";

const VARIANT_MAP: Record<
  BadgeVariant,
  { tone: BadgeTone; className?: string }
> = {
  default: { tone: "neutral" },
  section: { tone: "neutral", className: "ui-bdg--section" },
  muted: { tone: "neutral" },
  outline: { tone: "neutral", className: "ui-bdg--outline" },
  gold: { tone: "warning" },
};

export interface BadgeProps extends Omit<AffectBadgeProps, "tone"> {
  variant?: BadgeVariant;
}

export function Badge({ variant = "default", className, ...props }: BadgeProps) {
  const mapped = VARIANT_MAP[variant] ?? VARIANT_MAP.default;
  return <AffectBadge tone={mapped.tone} className={cn(mapped.className, className)} {...props} />;
}
