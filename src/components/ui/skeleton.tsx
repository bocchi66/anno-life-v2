import * as React from "react";
import {
  Skeleton,
  SkeletonAvatar,
  SkeletonCard,
  SkeletonTable,
  SkeletonText,
} from "@/components/wensity/skeleton";
import { cn } from "@/lib/utils";

export { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonTable, SkeletonText };

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line px-6 py-16 text-center",
        className,
      )}
    >
      {icon ? <div className="text-muted/60">{icon}</div> : null}
      <p className="display text-xl text-ink">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted">{description}</p> : null}
      {action}
    </div>
  );
}
