"use client";

import * as React from "react";
import {
  Select as WensitySelect,
  type SelectGroup,
  type SelectOption as WensitySelectOption,
  type SelectProps as WensitySelectProps,
  type SelectSize,
} from "@/components/wensity/select";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  disabled?: boolean;
}

export type { SelectGroup, SelectSize };

export interface SelectProps {
  options: SelectOption[];
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string, option: SelectOption) => void;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  optional?: boolean;
  size?: SelectSize;
  variant?: WensitySelectProps["variant"];
  disabled?: boolean;
  name?: string;
  required?: boolean;
  id?: string;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  "aria-label"?: string;
}

/**
 * Project Select backed by Wensity UI's Base UI Select.
 * Bridges legacy `onChange(value, option)` / `size` / `icon` / `className` props.
 */
export function Select({
  options,
  value,
  defaultValue,
  onChange,
  onValueChange,
  placeholder = "请选择…",
  label,
  hint,
  error,
  optional = false,
  size = "md",
  variant = "field",
  disabled,
  name,
  required,
  id,
  className,
  triggerClassName,
  contentClassName,
  "aria-label": ariaLabel,
}: SelectProps) {
  const mappedOptions = React.useMemo<WensitySelectOption[]>(
    () =>
      options.map((opt) => ({
        value: opt.value,
        label: opt.label,
        description: opt.description,
        leading: opt.leading ?? opt.icon,
        trailing: opt.trailing,
        disabled: opt.disabled,
      })),
    [options],
  );

  const handleValueChange = React.useCallback(
    (nextValue: string) => {
      onValueChange?.(nextValue);
      if (onChange) {
        const matched = options.find((o) => o.value === nextValue) ?? {
          value: nextValue,
          label: nextValue,
        };
        onChange(nextValue, matched);
      }
    },
    [onChange, onValueChange, options],
  );

  const resolvedLabel =
    label && optional ? (
      <span className="inline-flex items-center gap-1.5">
        <span>{label}</span>
        <span className="text-[11px] font-normal text-[var(--muted)]">可选</span>
      </span>
    ) : (
      label
    );

  return (
    <WensitySelect
      id={id}
      options={mappedOptions}
      value={value}
      defaultValue={defaultValue}
      onValueChange={handleValueChange}
      placeholder={placeholder}
      label={resolvedLabel}
      hint={hint}
      error={error}
      selectSize={size}
      variant={variant}
      disabled={disabled}
      name={name}
      required={required}
      aria-label={ariaLabel}
      containerClassName={cn(className)}
      triggerClassName={triggerClassName}
      contentClassName={contentClassName}
    />
  );
}
