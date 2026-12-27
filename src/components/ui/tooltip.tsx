"use client";

import * as React from "react";
import {
  Tooltip as WensityTooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/wensity/tooltip";

export { TooltipProvider, TooltipContent, TooltipTrigger, WensityTooltip as TooltipRoot };

export function Tooltip({
  children,
  content,
  side = "top",
  className,
}: {
  children: React.ReactNode;
  content: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
}) {
  return (
    <WensityTooltip>
      <TooltipTrigger asChild={React.isValidElement(children)}>
        {children}
      </TooltipTrigger>
      <TooltipContent side={side} className={className}>
        {content}
      </TooltipContent>
    </WensityTooltip>
  );
}
