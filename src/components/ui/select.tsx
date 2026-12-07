"use client";

import {
  Select as AffectSelect,
  type SelectOption,
  type SelectProps,
} from "@/components/affectui/select";

export type { SelectOption, SelectProps };

/** Project select: affectUI's single-file Select behind the shared ui path. */
export function Select(props: SelectProps) {
  return <AffectSelect {...props} />;
}
