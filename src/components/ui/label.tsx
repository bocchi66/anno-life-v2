"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      data-wensity-primitive=""
      data-slot="label"
      className={cn("text-xs font-medium tracking-wide text-muted uppercase", className)}
      {...props}
    />
  );
}
