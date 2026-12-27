import type { AssetKind, AssetStatus } from "@/db/schema";
import type { AssetsSummary, AssetWithMetrics } from "@/lib/assets";
import { toDateOnly } from "@/lib/utils";

export interface AssetItem {
  id: string;
  name: string;
  kind: AssetKind;
  status: AssetStatus;
  category: string;
  brand: string | null;
  purchasePriceCents: number;
  resalePriceCents: number | null;
  purchaseDate: string;
  retiredDate: string | null;
  warrantyUntil: string | null;
  note: string | null;
  holdingDays: number;
  netCostCents: number;
  dailyCostCents: number;
  warrantyActive: boolean | null;
  warrantyDaysLeft: number | null;
  createdAt: string;
  updatedAt: string;
}

export type AssetsSummaryData = AssetsSummary;

export function serializeAsset(row: AssetWithMetrics): AssetItem {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    status: row.status,
    category: row.category,
    brand: row.brand ?? null,
    purchasePriceCents: row.purchasePriceCents,
    resalePriceCents: row.resalePriceCents ?? null,
    purchaseDate: toDateOnly(row.purchaseDate),
    retiredDate: row.retiredDate ? toDateOnly(row.retiredDate) : null,
    warrantyUntil: row.warrantyUntil ? toDateOnly(row.warrantyUntil) : null,
    note: row.note ?? null,
    holdingDays: row.holdingDays,
    netCostCents: row.netCostCents,
    dailyCostCents: row.dailyCostCents,
    warrantyActive: row.warrantyActive,
    warrantyDaysLeft: row.warrantyDaysLeft,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function formatYuan(cents: number): string {
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return cents < 0 ? `-¥${formatted}` : `¥${formatted}`;
}

export const ASSET_KIND_META: Record<AssetKind, { label: string; toneClass: string }> = {
  long_term: {
    label: "长期耐用品",
    toneClass: "border-line bg-surface-2 text-ink",
  },
  short_term: {
    label: "短期消耗/订阅",
    toneClass: "border-line bg-surface text-muted",
  },
};

export const ASSET_STATUS_META: Record<AssetStatus, { label: string; toneClass: string }> = {
  in_use: {
    label: "在役中",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  idle: {
    label: "闲置中",
    toneClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  retired: {
    label: "已退役",
    toneClass: "border-line bg-surface-2 text-muted",
  },
  sold: {
    label: "已转手",
    toneClass:
      "border-[var(--primitive-accent-border)] bg-[var(--primitive-accent-surface)] text-[var(--accent)]",
  },
};

export const ASSET_CATEGORIES = [
  "数码硬件",
  "外设配件",
  "家用电器",
  "家具家居",
  "摄影器材",
  "户外运动",
  "软件订阅",
  "日常消耗",
  "其他",
] as const;
