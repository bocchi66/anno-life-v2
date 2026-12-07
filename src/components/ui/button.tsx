"use client";

import * as React from "react";
import {
  Button as AffectButton,
  type ButtonProps as AffectButtonProps,
} from "@/components/affectui/button";
import { cn } from "@/lib/utils";

/**
 * Project button built on affectUI's Button.
 * Keeps the app's existing variant/size names (and `asChild`) so pages do not
 * need to change, while every button renders with affectUI's component.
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
  { variant: NonNullable<AffectButtonProps["variant"]>; className?: string }
> = {
  default: { variant: "primary" },
  accent: { variant: "primary", className: "ui-button--accent" },
  outline: { variant: "secondary" },
  subtle: { variant: "secondary", className: "ui-button--subtle" },
  ghost: { variant: "ghost" },
  danger: { variant: "destructive" },
  link: { variant: "ghost", className: "ui-button--link" },
};

const SIZE_MAP: Record<
  ButtonSize,
  { size: NonNullable<AffectButtonProps["size"]>; className?: string }
> = {
  sm: { size: "sm" },
  md: { size: "md" },
  lg: { size: "lg" },
  icon: { size: "md", className: "ui-button--icon" },
  "icon-sm": { size: "sm", className: "ui-button--icon-sm" },
};

export interface ButtonProps extends Omit<AffectButtonProps, "variant" | "size"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "default", size = "md", className, ...props }, ref) => {
    const mappedVariant = VARIANT_MAP[variant] ?? VARIANT_MAP.default;
    const mappedSize = SIZE_MAP[size] ?? SIZE_MAP.md;

    return (
      <AffectButton
        ref={ref}
        variant={mappedVariant.variant}
        size={mappedSize.size}
        className={cn(mappedVariant.className, mappedSize.className, className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
