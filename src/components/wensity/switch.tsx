"use client";

import * as React from "react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

export type SwitchSize = "sm" | "md" | "lg";
export type SwitchVariant = "minimal" | "elevated" | "segmented" | "power";

export type SwitchChangeHandler = (checked: boolean, eventDetails?: unknown) => void;

export interface SwitchProps
  extends Omit<
    React.ComponentPropsWithoutRef<typeof BaseSwitch.Root>,
    "className" | "onCheckedChange" | "render"
  > {
  onCheckedChange?: SwitchChangeHandler;
  label?: React.ReactNode;
  description?: React.ReactNode;
  error?: React.ReactNode;
  switchSize?: SwitchSize;
  variant?: SwitchVariant;
  labelPosition?: "left" | "right";
  fullWidth?: boolean;
  className?: string;
  containerClassName?: string;
  controlClassName?: string;
  labelClassName?: string;
  descriptionClassName?: string;
}

const trackSizes: Record<SwitchSize, string> = {
  sm: "h-5 w-9",
  md: "h-6 w-11",
  lg: "h-7 w-[3.25rem]",
};

const knobSizes: Record<SwitchSize, string> = {
  sm: "size-4",
  md: "size-5",
  lg: "size-6",
};

const knobCheckedTranslate: Record<SwitchSize, string> = {
  sm: "translate-x-3.5",
  md: "translate-x-[18px]",
  lg: "translate-x-[22px]",
};

const segmentedSizes: Record<SwitchSize, string> = {
  sm: "h-7 w-[4.5rem] text-[10px]",
  md: "h-8 w-[5.25rem] text-[11px]",
  lg: "h-9 w-24 text-xs",
};

const iconSizes: Record<SwitchSize, string> = {
  sm: "size-7",
  md: "size-8",
  lg: "size-9",
};

const labelSizes: Record<SwitchSize, string> = {
  sm: "text-[13px]",
  md: "text-sm",
  lg: "text-[15px]",
};

const rowGap: Record<SwitchSize, string> = {
  sm: "gap-3",
  md: "gap-3.5",
  lg: "gap-4",
};

const controlOffset: Record<SwitchSize, string> = {
  sm: "mt-px",
  md: "mt-0.5",
  lg: "mt-0.5",
};

const focusRing = cn(
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)]",
  "focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
);

const smTouchTarget =
  "before:absolute before:inset-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:h-11 before:w-11 before:content-['']";

const trackOff = cn(
  "border border-transparent",
  "bg-[color-mix(in_srgb,var(--foreground)_10%,var(--background))]",
  "dark:bg-[color-mix(in_srgb,var(--foreground)_16%,var(--background))]",
  "data-hover:bg-[color-mix(in_srgb,var(--foreground)_14%,var(--background))]",
  "dark:data-hover:bg-[color-mix(in_srgb,var(--foreground)_20%,var(--background))]",
);

const trackOnPill = cn(
  "border border-[color-mix(in_srgb,var(--apple-green)_30%,transparent)]",
  "bg-[var(--apple-green)]",
);

const trackOnPower = cn(
  "border border-[color-mix(in_srgb,var(--foreground)_10%,transparent)]",
  "bg-[var(--primitive-control-solid)]",
);

const trackOnError = cn(
  "border border-[var(--primitive-destructive-border)]",
  "bg-[var(--primitive-destructive)]",
);

const knobBase = cn(
  "pointer-events-none rounded-full bg-white will-change-transform",
  "transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
  "shadow-[0_1px_2px_rgba(0,0,0,0.2),0_0_0_1px_rgba(0,0,0,0.04)]",
);

const knobElevated = cn(
  "shadow-[0_1px_3px_rgba(0,0,0,0.24),0_0_0_1px_rgba(0,0,0,0.05)]",
);

const shellOff = cn(
  "border border-[var(--border-strong)]",
  "bg-[color-mix(in_srgb,var(--foreground)_6%,var(--background))]",
  "dark:bg-[color-mix(in_srgb,var(--foreground)_10%,var(--background))]",
);

const shellOn = cn(
  "border border-[color-mix(in_srgb,var(--foreground)_12%,transparent)]",
  "bg-[color-mix(in_srgb,var(--foreground)_9%,var(--background))]",
  "dark:border-[color-mix(in_srgb,var(--foreground)_14%,transparent)] dark:bg-[color-mix(in_srgb,var(--foreground)_16%,var(--background))]",
);

function knobClasses(elevatedKnob: boolean) {
  return cn(knobBase, elevatedKnob && knobElevated);
}

function resolvePillTrack(checked: boolean, error?: React.ReactNode, mode: "pill" | "power" = "pill") {
  if (error && checked) return trackOnError;
  if (checked) return mode === "power" ? trackOnPower : trackOnPill;
  return trackOff;
}

function resolveSegmentedShell(checked: boolean, error?: React.ReactNode) {
  if (error && checked) {
    return cn("border border-[var(--primitive-destructive-border)]", "bg-[var(--primitive-destructive-surface)]");
  }
  return checked ? shellOn : shellOff;
}

function SwitchCheckIcon({ className, slot }: { className?: string; slot?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" data-slot={slot} className={cn("size-3.5", className)}>
      <path
        d="M3.5 8.2 6.4 11.1 12.6 4.9"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
      />
    </svg>
  );
}

function SwitchPowerIcon({ checked, error }: { checked: boolean; error?: React.ReactNode }) {
  return (
    <span className="relative size-3.5">
      <span data-slot="switch-power-icon" data-active={!checked} aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none" className="size-3.5 text-[var(--muted-foreground)]">
          <path d="M8 3.25v3.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
          <path d="M5.35 5.35a3.65 3.65 0 1 0 5.3 0" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
        </svg>
      </span>
      <span data-slot="switch-power-icon" data-active={checked} aria-hidden="true">
        <SwitchCheckIcon
          slot="switch-power-check"
          className={error ? "text-[var(--primitive-destructive-foreground)]" : "text-[var(--primitive-control-solid-foreground)]"}
        />
      </span>
    </span>
  );
}

const segmentActiveText = "text-[var(--foreground)]";
const segmentInactiveText = "text-[var(--muted-foreground)]";

type SwitchControlRenderProps = {
  checked: boolean;
  disabled?: boolean;
  error?: React.ReactNode;
  switchSize: SwitchSize;
  variant: SwitchVariant;
  className?: string;
};

function buildSwitchControl({ checked, disabled, error, switchSize, variant, className }: SwitchControlRenderProps) {
  if (variant === "segmented") {
    return {
      className: cn(
        "relative grid shrink-0 cursor-pointer grid-cols-2 items-center overflow-hidden rounded-full p-0.5 transition-colors duration-200 ease-out",
        resolveSegmentedShell(checked, error),
        focusRing,
        disabled && "cursor-not-allowed opacity-45",
        segmentedSizes[switchSize],
        className,
      ),
      children: (
        <>
          <span
            data-slot="switch-segment-indicator"
            aria-hidden="true"
            className={cn(
              "absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full will-change-transform transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
              checked ? "translate-x-full" : "translate-x-0",
              checked && error ? cn("bg-[var(--primitive-destructive)]", "shadow-[0_1px_1px_rgba(0,0,0,0.18)]") : knobBase,
            )}
          />
          <span
            data-slot="switch-segment-label"
            className={cn("relative z-[2] text-center font-medium tracking-[-0.01em]", checked ? segmentInactiveText : segmentActiveText)}
          >
            Off
          </span>
          <span
            data-slot="switch-segment-label"
            className={cn(
              "relative z-[2] text-center font-medium tracking-[-0.01em]",
              checked ? (error ? "text-[var(--primitive-destructive-foreground)]" : segmentActiveText) : segmentInactiveText,
            )}
          >
            On
          </span>
        </>
      ),
    };
  }

  if (variant === "power") {
    return {
      className: cn(
        "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 ease-out",
        resolvePillTrack(checked, error, "power"),
        focusRing,
        iconSizes[switchSize],
        disabled && "cursor-not-allowed opacity-45",
        switchSize === "sm" && smTouchTarget,
        className,
      ),
      children: <SwitchPowerIcon checked={checked} error={error} />,
    };
  }

  const elevatedKnob = variant === "elevated";

  return {
    className: cn(
      "relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-out",
      resolvePillTrack(checked, error),
      focusRing,
      trackSizes[switchSize],
      disabled && "cursor-not-allowed opacity-45",
      switchSize === "sm" && smTouchTarget,
      className,
    ),
    children: (
      <BaseSwitch.Thumb
        data-slot="switch-knob"
        data-size={switchSize}
        aria-hidden="true"
        className={cn(
          knobClasses(elevatedKnob),
          knobSizes[switchSize],
          checked ? knobCheckedTranslate[switchSize] : "translate-x-0",
        )}
      />
    ),
  };
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  (
    {
      id,
      className,
      containerClassName,
      controlClassName,
      labelClassName,
      descriptionClassName,
      label,
      description,
      error,
      switchSize = "sm",
      variant = "elevated",
      labelPosition = "right",
      fullWidth,
      checked,
      defaultChecked = false,
      disabled,
      onCheckedChange,
      inputRef,
      "aria-describedby": ariaDescribedBy,
      ...props
    },
    ref,
  ) => {
    const reactId = React.useId();
    const switchId = id ?? `ui-switch-${reactId}`;
    const descriptionId = description ? `${switchId}-description` : undefined;
    const errorId = error ? `${switchId}-error` : undefined;
    const isControlled = checked !== undefined;
    const [uncontrolledChecked, setUncontrolledChecked] = React.useState(defaultChecked);
    const isChecked = isControlled ? checked : uncontrolledChecked;
    const describedBy = [ariaDescribedBy, errorId, descriptionId].filter(Boolean).join(" ") || undefined;
    const hasCopy = Boolean(label || description || error);
    const alignStart = Boolean(description || error);
    const shouldFullWidth = fullWidth ?? hasCopy;

    const handleCheckedChange = React.useCallback(
      (next: boolean, eventDetails: unknown) => {
        if (!isControlled) setUncontrolledChecked(next);
        onCheckedChange?.(next, eventDetails);
      },
      [isControlled, onCheckedChange],
    );

    const rendered = buildSwitchControl({
      checked: isChecked,
      disabled,
      error,
      switchSize,
      variant,
      className: controlClassName,
    });

    const control = (
      <BaseSwitch.Root
        ref={ref}
        id={switchId}
        checked={isChecked}
        disabled={disabled}
        onCheckedChange={handleCheckedChange}
        inputRef={inputRef}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        data-slot="switch-control"
        data-variant={variant}
        className={rendered.className}
        {...props}
      >
        {rendered.children}
      </BaseSwitch.Root>
    );

    if (!hasCopy) {
      return (
        <span data-wensity-primitive="" className={cn("inline-flex shrink-0 items-center", containerClassName, className)}>
          {control}
        </span>
      );
    }

    const copy = (
      <span className="min-w-0 flex-1">
        {label ? (
          typeof label === "string" || typeof label === "number" ? (
            <span
              className={cn(
                "block font-medium leading-snug tracking-[-0.015em] text-[var(--foreground)]",
                labelSizes[switchSize],
                disabled && "text-[var(--muted-foreground)]",
                labelClassName,
              )}
            >
              {label}
            </span>
          ) : (
            label
          )
        ) : null}
        {description ? (
          <span
            id={descriptionId}
            className={cn("mt-1 block text-[12px] leading-5 text-[var(--muted-foreground)]", descriptionClassName)}
          >
            {description}
          </span>
        ) : null}
        {error ? (
          <span id={errorId} className="mt-1 block text-[12px] leading-5 text-[var(--primitive-destructive)]">
            {error}
          </span>
        ) : null}
      </span>
    );

    return (
      <label
        data-wensity-primitive=""
        data-slot="switch"
        htmlFor={switchId}
        className={cn(
          "group/switch relative flex cursor-pointer select-none",
          alignStart ? "items-start" : "items-center",
          rowGap[switchSize],
          shouldFullWidth ? "w-full" : "w-fit",
          disabled && "cursor-not-allowed",
          labelPosition === "left" && "justify-between",
          containerClassName,
          className,
        )}
      >
        {labelPosition === "left" ? (
          <>
            {copy}
            <span className={cn("shrink-0", alignStart && controlOffset[switchSize])}>{control}</span>
          </>
        ) : (
          <>
            <span className={cn("shrink-0", alignStart && controlOffset[switchSize])}>{control}</span>
            {copy}
          </>
        )}
      </label>
    );
  },
);

Switch.displayName = "Switch";
