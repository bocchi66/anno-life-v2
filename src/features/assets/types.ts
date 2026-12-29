import type { AssetKind, AssetStatus } from "@/db/schema";
import {
  ASSET_STATUS_TONE_META,
  DEFAULT_ASSET_CATEGORIES,
  DEFAULT_ASSET_KINDS,
  DEFAULT_ASSET_STATUSES,
} from "@/lib/asset-config";
import type { AssetConfigBundle, AssetsSummary, AssetWithMetrics } from "@/lib/assets";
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
export type { AssetConfigBundle };
export { ASSET_STATUS_TONE_META };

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

export const ASSET_KIND_META: Record<string, { label: string; toneClass: string }> = {
  [DEFAULT_ASSET_KINDS[0]!.value]: {
    label: DEFAULT_ASSET_KINDS[0]!.label,
    toneClass: "border-line bg-surface-2 text-ink",
  },
  [DEFAULT_ASSET_KINDS[1]!.value]: {
    label: DEFAULT_ASSET_KINDS[1]!.label,
    toneClass: "border-line bg-surface text-muted",
  },
};

export const ASSET_STATUS_META: Record<string, { label: string; toneClass: string }> =
  Object.fromEntries(
    DEFAULT_ASSET_STATUSES.map((s) => [
      s.value,
      { label: s.label, toneClass: ASSET_STATUS_TONE_META[s.tone].toneClass },
    ]),
  );

export const ASSET_CATEGORIES = DEFAULT_ASSET_CATEGORIES;
