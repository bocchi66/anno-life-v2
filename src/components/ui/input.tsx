"use client";

import * as React from "react";
import { Input as BaseInput } from "@base-ui/react/input";
import {
  Input as WensityInput,
  type InputProps as WensityInputProps,
} from "@/components/wensity/input";
import { cn } from "@/lib/utils";

export interface InputProps extends WensityInputProps {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, hint, error, leftIcon, rightIcon, clearable, ...props }, ref) => {
    if (label || hint || error || leftIcon || rightIcon || clearable) {
      return (
        <WensityInput
          ref={ref}
          type={type}
          label={label}
          hint={hint}
          error={error}
          leftIcon={leftIcon}
          rightIcon={rightIcon}
          clearable={clearable}
          className={className}
          {...props}
        />
      );
    }

    return (
      <BaseInput
        ref={ref}
        type={type}
        data-wensity-primitive=""
        data-surface="field"
        className={cn(
          "flex h-9 w-full rounded-[var(--primitive-radius-control)] px-3 py-1 text-sm text-ink transition-colors",
          "placeholder:text-[var(--primitive-text-placeholder)]",
          "focus-visible:border-[color-mix(in_srgb,var(--foreground)_24%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
          "disabled:cursor-not-allowed disabled:opacity-45",
          "file:border-0 file:bg-transparent file:text-sm file:font-medium",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    data-wensity-primitive=""
    data-surface="field"
    className={cn(
      "flex min-h-24 w-full resize-y rounded-[var(--primitive-radius-control)] px-3 py-2 text-sm text-ink transition-colors",
      "placeholder:text-[var(--primitive-text-placeholder)]",
      "focus-visible:border-[color-mix(in_srgb,var(--foreground)_24%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
      "disabled:cursor-not-allowed disabled:opacity-45",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Input, Textarea };
