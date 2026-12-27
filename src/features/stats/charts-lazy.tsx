"use client";

import dynamic from "next/dynamic";

function ChartSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div
      className="w-full animate-pulse rounded-xl bg-surface-2/70"
      style={{ height: `${height}px` }}
      aria-hidden="true"
    />
  );
}

export const MonthlyCompletionsChart = dynamic(
  () => import("./charts").then((m) => m.MonthlyCompletionsChart),
  { ssr: false, loading: () => <ChartSkeleton height={240} /> },
);

export const ActivityChart = dynamic(
  () => import("./charts").then((m) => m.ActivityChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);

export const RatingDistributionChart = dynamic(
  () => import("./charts").then((m) => m.RatingDistributionChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);

export const GenrePie = dynamic(
  () => import("./charts").then((m) => m.GenrePie),
  { ssr: false, loading: () => <ChartSkeleton height={240} /> },
);

export const DecadeChart = dynamic(
  () => import("./charts").then((m) => m.DecadeChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);
