"use client";

import * as React from "react";
import {
  Button as WensityButton,
  type ButtonProps as WensityButtonProps,
} from "@/components/wensity/button";
import { cn } from "@/lib/utils";

/**
 * Project Button built on Wensity UI's Base UI Button.
 * Preserves existing Anon Life variant/size/icon prop names while applying
 * Wensity's surface roles and Apple HIG tokens.
 */
export type ButtonVariant =
  | "default"
  | "accent"
  | "outline"
  | "subtle"
  | "ghost"
  | "danger"
  | "link";

export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const VARIANT_MAP: Record<
  ButtonVariant,
  { variant: NonNullable<WensityButtonProps["variant"]>; className?: string }
> = {
  default: { variant: "default" },
  accent: { variant: "default", className: "wensity-button--accent" },
  outline: { variant: "outline" },
  subtle: { variant: "secondary" },
  ghost: { variant: "ghost" },
  danger: { variant: "destructive" },
  link: { variant: "link", className: "text-[var(--section)]" },
};

const SIZE_MAP: Record<
  ButtonSize,
  { size: NonNullable<WensityButtonProps["size"]>; className?: string }
> = {
  sm: { size: "sm" },
  md: { size: "md" },
  lg: { size: "lg" },
  icon: { size: "icon" },
  "icon-sm": { size: "icon", className: "size-7" },
};

export interface ButtonProps
  extends Omit<WensityButtonProps, "variant" | "size" | "leftIcon" | "rightIcon"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "default", size = "md", icon, iconRight, leftIcon, rightIcon, className, ...props }, ref) => {
    const mappedVariant = VARIANT_MAP[variant] ?? VARIANT_MAP.default;
    const mappedSize = SIZE_MAP[size] ?? SIZE_MAP.md;

    return (
      <WensityButton
        ref={ref}
        variant={mappedVariant.variant}
        size={mappedSize.size}
        leftIcon={leftIcon ?? icon}
        rightIcon={rightIcon ?? iconRight}
        className={cn(mappedVariant.className, mappedSize.className, className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
