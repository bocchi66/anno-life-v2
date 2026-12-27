"use client";

import dynamic from "next/dynamic";

function ChartSkeleton({ height }: { height: number }) {
  return <div className="w-full animate-pulse rounded-xl bg-surface-2/60" style={{ height }} />;
}

export const WorkbenchMonthlyOutputChart = dynamic(
  () => import("./workbench-charts").then((m) => m.WorkbenchMonthlyOutputChart),
  { ssr: false, loading: () => <ChartSkeleton height={240} /> },
);

export const WorkbenchModulePieChart = dynamic(
  () => import("./workbench-charts").then((m) => m.WorkbenchModulePieChart),
  { ssr: false, loading: () => <ChartSkeleton height={240} /> },
);

export const WorkbenchFocusHealthChart = dynamic(
  () => import("./workbench-charts").then((m) => m.WorkbenchFocusHealthChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);

export const WorkbenchFinanceChart = dynamic(
  () => import("./workbench-charts").then((m) => m.WorkbenchFinanceChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);

export const WorkbenchExpenseCategoryChart = dynamic(
  () => import("./workbench-charts").then((m) => m.WorkbenchExpenseCategoryChart),
  { ssr: false, loading: () => <ChartSkeleton height={220} /> },
);
