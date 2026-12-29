import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Asset, AssetKind, AssetStatus } from "@/db/schema";
import {
  DEFAULT_ASSET_CATEGORIES,
  DEFAULT_ASSET_CONFIG,
  DEFAULT_ASSET_KINDS,
  DEFAULT_ASSET_STATUSES,
  normalizeAssetConfig,
  type AssetConfig,
} from "@/lib/asset-config";
import { getAssetConfig, saveAssetConfig } from "@/lib/settings";
import { toDateOnly, todayISO } from "@/lib/utils";
import type { AssetConfigAction } from "@/lib/validation";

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
  byKind: Array<{ kind: string; count: number }>;
}

export interface AssetConfigBundle {
  config: AssetConfig;
  kindUsage: Record<string, number>;
  categoryUsage: Record<string, number>;
  statusUsage: Record<string, number>;
  unmanagedKinds: Array<{ value: string; count: number }>;
  unmanagedCategories: Array<{ name: string; count: number }>;
  unmanagedStatuses: Array<{ value: string; count: number }>;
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
  const [items, config] = await Promise.all([
    listAssetsWithMetrics({ todayYmd }, dbOverride),
    getAssetConfig(dbOverride),
  ]);
  return computeAssetsSummary(items, config);
}

export function computeAssetsSummary(
  items: AssetWithMetrics[],
  config: AssetConfig = DEFAULT_ASSET_CONFIG,
): AssetsSummary {
  const activeStatusSet = new Set(
    config.statuses.filter((s) => s.countsAsActive).map((s) => s.value),
  );
  if (activeStatusSet.size === 0 && config.statuses.length === 0) {
    activeStatusSet.add("in_use");
    activeStatusSet.add("idle");
  }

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
  const kindCountMap = new Map<string, number>();

  for (const item of items) {
    const isActive = activeStatusSet.has(item.status);
    if (isActive) {
      activeCount += 1;
      activePurchaseCents += item.purchasePriceCents;
      activeDailyCostCents += item.dailyCostCents;
    }
    if (item.kind === "long_term") longTermCount += 1;
    else if (item.kind === "short_term") shortTermCount += 1;

    kindCountMap.set(item.kind, (kindCountMap.get(item.kind) ?? 0) + 1);

    totalPurchaseCents += item.purchasePriceCents;
    totalResaleCents += item.resalePriceCents ?? 0;
    totalNetCostCents += item.netCostCents;
    allDailyCostCents += item.dailyCostCents;

    if (
      item.warrantyActive === true &&
      item.warrantyDaysLeft !== null &&
      item.warrantyDaysLeft <= 30
    ) {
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

  const byKind = Array.from(kindCountMap.entries())
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count);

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
    byKind,
  };
}

export async function getAssetConfigWithUsage(
  dbOverride?: DB,
): Promise<AssetConfigBundle> {
  const db = dbOverride ?? (await getDb());
  const [config, kindRows, catRows, statusRows] = await Promise.all([
    getAssetConfig(db),
    db
      .select({
        kind: schema.assets.kind,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.assets)
      .groupBy(schema.assets.kind),
    db
      .select({
        category: schema.assets.category,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.assets)
      .groupBy(schema.assets.category),
    db
      .select({
        status: schema.assets.status,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.assets)
      .groupBy(schema.assets.status),
  ]);

  const kindUsage: Record<string, number> = {};
  const unmanagedKinds: Array<{ value: string; count: number }> = [];
  const managedKinds = new Set(config.kinds.map((k) => k.value));
  for (const r of kindRows) {
    const count = Number(r.c ?? 0);
    kindUsage[r.kind] = count;
    if (!managedKinds.has(r.kind)) {
      unmanagedKinds.push({ value: r.kind, count });
    }
  }
  unmanagedKinds.sort((a, b) => b.count - a.count);

  const categoryUsage: Record<string, number> = {};
  const unmanagedCategories: Array<{ name: string; count: number }> = [];
  const managedCats = new Set(config.categories);
  for (const r of catRows) {
    const count = Number(r.c ?? 0);
    categoryUsage[r.category] = count;
    if (!managedCats.has(r.category)) {
      unmanagedCategories.push({ name: r.category, count });
    }
  }
  unmanagedCategories.sort((a, b) => b.count - a.count);

  const statusUsage: Record<string, number> = {};
  const unmanagedStatuses: Array<{ value: string; count: number }> = [];
  const managedStatuses = new Set(config.statuses.map((s) => s.value));
  for (const r of statusRows) {
    const count = Number(r.c ?? 0);
    statusUsage[r.status] = count;
    if (!managedStatuses.has(r.status)) {
      unmanagedStatuses.push({ value: r.status, count });
    }
  }
  unmanagedStatuses.sort((a, b) => b.count - a.count);

  return {
    config,
    kindUsage,
    categoryUsage,
    statusUsage,
    unmanagedKinds,
    unmanagedCategories,
    unmanagedStatuses,
  };
}

export async function mutateAssetConfig(
  action: AssetConfigAction,
  dbOverride?: DB,
): Promise<AssetConfigBundle> {
  const db = dbOverride ?? (await getDb());
  const config = await getAssetConfig(db);

  switch (action.action) {
    case "addKind": {
      const label = action.label.trim();
      const dupByLabel = config.kinds.some((k) => k.label === label);
      const dupByValue = config.kinds.some((k) => k.value === label);
      if (dupByLabel) {
        throw new Error(`资产类型「${label}」已存在`);
      }
      const value = dupByValue ? `kind_${randomUUID().slice(0, 8)}` : label;
      config.kinds.push({ value, label });
      await saveAssetConfig(config, db);
      break;
    }

    case "renameKind": {
      const value = action.value.trim();
      const label = action.label.trim();
      const conflict = config.kinds.some((k) => k.value !== value && k.label === label);
      if (conflict) {
        throw new Error(`资产类型名称「${label}」已存在`);
      }
      const existing = config.kinds.find((k) => k.value === value);
      if (existing) {
        existing.label = label;
      } else {
        config.kinds.push({ value, label });
      }
      await saveAssetConfig(config, db);
      break;
    }

    case "deleteKind": {
      const value = action.value.trim();
      const migrateTo = action.migrateTo.trim();
      if (value === migrateTo) {
        throw new Error("迁移目标类型不能与待删除类型相同");
      }
      if (config.kinds.some((k) => k.value === value) && config.kinds.length <= 1) {
        throw new Error("至少保留一个资产类型");
      }
      if (!config.kinds.some((k) => k.value === migrateTo)) {
        config.kinds.push({ value: migrateTo, label: migrateTo });
      }
      config.kinds = config.kinds.filter((k) => k.value !== value);

      await db
        .update(schema.assets)
        .set({ kind: migrateTo, updatedAt: new Date() })
        .where(eq(schema.assets.kind, value));

      await saveAssetConfig(config, db);
      break;
    }

    case "addCategory": {
      const name = action.name.trim();
      if (!config.categories.includes(name)) {
        config.categories.push(name);
      }
      await saveAssetConfig(config, db);
      break;
    }

    case "renameCategory": {
      const from = action.from.trim();
      const to = action.to.trim();
      if (from !== to) {
        const idx = config.categories.indexOf(from);
        if (idx >= 0) {
          if (config.categories.includes(to)) {
            config.categories.splice(idx, 1);
          } else {
            config.categories[idx] = to;
          }
        } else if (!config.categories.includes(to)) {
          config.categories.push(to);
        }

        await db
          .update(schema.assets)
          .set({ category: to, updatedAt: new Date() })
          .where(eq(schema.assets.category, from));

        await saveAssetConfig(config, db);
      }
      break;
    }

    case "deleteCategory": {
      const name = action.name.trim();
      const migrateTo = action.migrateTo.trim();
      if (name === migrateTo) {
        throw new Error("迁移目标分类不能与待删除分类相同");
      }
      if (config.categories.includes(name) && config.categories.length <= 1) {
        throw new Error("至少保留一个物品分类");
      }
      if (!config.categories.includes(migrateTo)) {
        config.categories.push(migrateTo);
      }
      config.categories = config.categories.filter((c) => c !== name);

      await db
        .update(schema.assets)
        .set({ category: migrateTo, updatedAt: new Date() })
        .where(eq(schema.assets.category, name));

      await saveAssetConfig(config, db);
      break;
    }

    case "addStatus": {
      const label = action.label.trim();
      const dupByLabel = config.statuses.some((s) => s.label === label);
      const dupByValue = config.statuses.some((s) => s.value === label);
      if (dupByLabel) {
        throw new Error(`状态「${label}」已存在`);
      }
      const value = dupByValue ? `status_${randomUUID().slice(0, 8)}` : label;
      config.statuses.push({
        value,
        label,
        tone: action.tone,
        countsAsActive: action.countsAsActive,
      });
      await saveAssetConfig(config, db);
      break;
    }

    case "updateStatus": {
      const value = action.value.trim();
      const label = action.label.trim();
      const conflict = config.statuses.some((s) => s.value !== value && s.label === label);
      if (conflict) {
        throw new Error(`状态名称「${label}」已存在`);
      }
      const existing = config.statuses.find((s) => s.value === value);
      if (existing) {
        existing.label = label;
        existing.tone = action.tone;
        existing.countsAsActive = action.countsAsActive;
      } else {
        config.statuses.push({
          value,
          label,
          tone: action.tone,
          countsAsActive: action.countsAsActive,
        });
      }
      await saveAssetConfig(config, db);
      break;
    }

    case "deleteStatus": {
      const value = action.value.trim();
      const migrateTo = action.migrateTo.trim();
      if (value === migrateTo) {
        throw new Error("迁移目标状态不能与待删除状态相同");
      }
      if (config.statuses.some((s) => s.value === value) && config.statuses.length <= 1) {
        throw new Error("至少保留一个当前状态");
      }
      if (!config.statuses.some((s) => s.value === migrateTo)) {
        config.statuses.push({
          value: migrateTo,
          label: migrateTo,
          tone: "gray",
          countsAsActive: false,
        });
      }
      config.statuses = config.statuses.filter((s) => s.value !== value);

      await db
        .update(schema.assets)
        .set({ status: migrateTo, updatedAt: new Date() })
        .where(eq(schema.assets.status, value));

      await saveAssetConfig(config, db);
      break;
    }

    case "resetDefaults": {
      const mergedKinds = DEFAULT_ASSET_KINDS.map((d) => ({ ...d }));
      for (const k of config.kinds) {
        if (!mergedKinds.some((m) => m.value === k.value)) {
          mergedKinds.push({ ...k });
        }
      }

      const mergedCategories: string[] = [...DEFAULT_ASSET_CATEGORIES];
      for (const c of config.categories) {
        if (!mergedCategories.includes(c)) {
          mergedCategories.push(c);
        }
      }

      const mergedStatuses = DEFAULT_ASSET_STATUSES.map((d) => ({ ...d }));
      for (const s of config.statuses) {
        if (!mergedStatuses.some((m) => m.value === s.value)) {
          mergedStatuses.push({ ...s });
        }
      }

      await saveAssetConfig(
        normalizeAssetConfig({
          kinds: mergedKinds,
          categories: mergedCategories,
          statuses: mergedStatuses,
        }),
        db,
      );
      break;
    }
  }

  return getAssetConfigWithUsage(db);
}
