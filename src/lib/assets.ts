import { and, desc, eq, ilike, or } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Asset, AssetKind, AssetStatus } from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";

export interface AssetMetrics {
  holdingDays: number;
  netCostCents: number;
  dailyCostCents: number;
  warrantyActive: boolean | null;
  warrantyDaysLeft: number | null;
}

export type AssetWithMetrics = Asset & AssetMetrics;

export interface AssetCategorySummary {
  category: string;
  count: number;
  totalPurchaseCents: number;
  totalNetCostCents: number;
  dailyCostCents: number;
}

export interface AssetsSummary {
  totalCount: number;
  activeCount: number;
  longTermCount: number;
  shortTermCount: number;
  totalPurchaseCents: number;
  activePurchaseCents: number;
  totalResaleCents: number;
  totalNetCostCents: number;
  activeDailyCostCents: number;
  allDailyCostCents: number;
  expiringWarrantyCount: number;
  byCategory: AssetCategorySummary[];
}

function parseYmdToUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return Date.UTC(year, month - 1, day);
}

function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, "\\$&");
}

export function diffDaysInclusive(startYmd: string, endYmd: string): number {
  const startMs = parseYmdToUtcMs(startYmd);
  const endMs = parseYmdToUtcMs(endYmd);
  if (startMs === null || endMs === null) return 1;
  const days = Math.floor((endMs - startMs) / 86_400_000) + 1;
  return Math.max(1, days);
}

export function computeAssetMetrics(
  asset: Pick<
    Asset,
    | "purchasePriceCents"
    | "resalePriceCents"
    | "purchaseDate"
    | "retiredDate"
    | "warrantyUntil"
    | "status"
  >,
  todayYmd = todayISO(),
): AssetMetrics {
  const purchaseYmd = toDateOnly(asset.purchaseDate) || todayYmd;
  const retiredYmd = asset.retiredDate ? toDateOnly(asset.retiredDate) : "";
  const endYmd = retiredYmd || todayYmd;

  const holdingDays = diffDaysInclusive(purchaseYmd, endYmd);
  const resale = asset.resalePriceCents ?? 0;
  const netCostCents = Math.max(0, asset.purchasePriceCents - resale);
  const dailyCostCents = Math.round(netCostCents / holdingDays);

  let warrantyActive: boolean | null = null;
  let warrantyDaysLeft: number | null = null;
  if (asset.warrantyUntil) {
    const warrantyYmd = toDateOnly(asset.warrantyUntil);
    const warrantyMs = warrantyYmd ? parseYmdToUtcMs(warrantyYmd) : null;
    const todayMs = parseYmdToUtcMs(todayYmd);
    if (warrantyMs !== null && todayMs !== null) {
      warrantyDaysLeft = Math.floor((warrantyMs - todayMs) / 86_400_000);
      warrantyActive = warrantyDaysLeft >= 0;
    }
  }

  return {
    holdingDays,
    netCostCents,
    dailyCostCents,
    warrantyActive,
    warrantyDaysLeft,
  };
}

export async function listAssetsWithMetrics(
  filters?: {
    kind?: AssetKind;
    status?: AssetStatus;
    category?: string;
    q?: string;
    todayYmd?: string;
  },
  dbOverride?: DB,
): Promise<AssetWithMetrics[]> {
  const db = dbOverride ?? (await getDb());
  const conditions = [];

  if (filters?.kind) {
    conditions.push(eq(schema.assets.kind, filters.kind));
  }
  if (filters?.status) {
    conditions.push(eq(schema.assets.status, filters.status));
  }
  if (filters?.category) {
    conditions.push(eq(schema.assets.category, filters.category));
  }
  if (filters?.q?.trim()) {
    const kw = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(
      or(
        ilike(schema.assets.name, kw),
        ilike(schema.assets.brand, kw),
        ilike(schema.assets.category, kw),
        ilike(schema.assets.note, kw),
      ),
    );
  }

  const rows = await db
    .select()
    .from(schema.assets)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(schema.assets.purchaseDate), desc(schema.assets.createdAt));

  const todayYmd = filters?.todayYmd ?? todayISO();
  return rows.map((row) => ({
    ...row,
    ...computeAssetMetrics(row, todayYmd),
  }));
}

export async function getAssetsSummary(
  todayYmd = todayISO(),
  dbOverride?: DB,
): Promise<AssetsSummary> {
  const items = await listAssetsWithMetrics({ todayYmd }, dbOverride);
  return computeAssetsSummary(items);
}

export function computeAssetsSummary(items: AssetWithMetrics[]): AssetsSummary {

  let activeCount = 0;
  let longTermCount = 0;
  let shortTermCount = 0;
  let totalPurchaseCents = 0;
  let activePurchaseCents = 0;
  let totalResaleCents = 0;
  let totalNetCostCents = 0;
  let activeDailyCostCents = 0;
  let allDailyCostCents = 0;
  let expiringWarrantyCount = 0;

  const categoryMap = new Map<string, AssetCategorySummary>();

  for (const item of items) {
    const isActive = item.status === "in_use" || item.status === "idle";
    if (isActive) {
      activeCount += 1;
      activePurchaseCents += item.purchasePriceCents;
      activeDailyCostCents += item.dailyCostCents;
    }
    if (item.kind === "long_term") longTermCount += 1;
    else shortTermCount += 1;

    totalPurchaseCents += item.purchasePriceCents;
    totalResaleCents += item.resalePriceCents ?? 0;
    totalNetCostCents += item.netCostCents;
    allDailyCostCents += item.dailyCostCents;

    if (item.warrantyActive === true && item.warrantyDaysLeft !== null && item.warrantyDaysLeft <= 30) {
      expiringWarrantyCount += 1;
    }

    const cat = categoryMap.get(item.category) ?? {
      category: item.category,
      count: 0,
      totalPurchaseCents: 0,
      totalNetCostCents: 0,
      dailyCostCents: 0,
    };
    cat.count += 1;
    cat.totalPurchaseCents += item.purchasePriceCents;
    cat.totalNetCostCents += item.netCostCents;
    cat.dailyCostCents += item.dailyCostCents;
    categoryMap.set(item.category, cat);
  }

  const byCategory = Array.from(categoryMap.values()).sort(
    (a, b) => b.totalNetCostCents - a.totalNetCostCents,
  );

  return {
    totalCount: items.length,
    activeCount,
    longTermCount,
    shortTermCount,
    totalPurchaseCents,
    activePurchaseCents,
    totalResaleCents,
    totalNetCostCents,
    activeDailyCostCents,
    allDailyCostCents,
    expiringWarrantyCount,
    byCategory,
  };
}
