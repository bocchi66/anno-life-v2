import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  DEFAULT_ASSET_CONFIG,
  normalizeAssetConfig,
  parseAssetConfig,
  resolveAssetKindLabel,
  resolveAssetStatusOption,
} from "./asset-config";
import {
  computeAssetMetrics,
  diffDaysInclusive,
  getAssetConfigWithUsage,
  getAssetsSummary,
  listAssetsWithMetrics,
  mutateAssetConfig,
} from "./assets";
import { saveAssetConfig } from "./settings";

describe("asset-config pure helpers", () => {
  it("normalizes partial/invalid configs and resolves custom kind/status labels", () => {
    expect(parseAssetConfig("")).toEqual(DEFAULT_ASSET_CONFIG);
    expect(parseAssetConfig("bad-json")).toEqual(DEFAULT_ASSET_CONFIG);

    const normalized = normalizeAssetConfig({
      kinds: [{ value: "collectible", label: "收藏品" }],
      categories: ["乐器", "乐器", ""],
      statuses: [{ value: "lent", label: "外借中", tone: "invalid_tone", countsAsActive: true }],
    });

    expect(normalized.kinds).toEqual([{ value: "collectible", label: "收藏品" }]);
    expect(normalized.categories).toEqual(["乐器"]);
    expect(normalized.statuses[0]).toMatchObject({
      value: "lent",
      label: "外借中",
      tone: "gray",
      countsAsActive: true,
    });
    expect(resolveAssetKindLabel("collectible", normalized)).toBe("收藏品");
    expect(resolveAssetStatusOption("lent", normalized).label).toBe("外借中");
  });
});

describe("computeAssetMetrics", () => {
  it("computes inclusive holding days and daily cost for an active asset", () => {
    expect(diffDaysInclusive("2026-12-01", "2026-12-10")).toBe(10);
    expect(diffDaysInclusive("2026-12-26", "2026-12-26")).toBe(1);

    const metrics = computeAssetMetrics(
      {
        purchasePriceCents: 100000, // ¥1000.00
        resalePriceCents: null,
        purchaseDate: "2026-12-01",
        retiredDate: null,
        warrantyUntil: "2027-01-10",
        status: "in_use",
      },
      "2026-12-20",
    );

    expect(metrics.holdingDays).toBe(20);
    expect(metrics.netCostCents).toBe(100000);
    expect(metrics.dailyCostCents).toBe(5000); // ¥50.00/day
    expect(metrics.warrantyActive).toBe(true);
    expect(metrics.warrantyDaysLeft).toBe(21);
  });

  it("freezes holding days at retiredDate, deducts resale price, and clamps net cost at zero", () => {
    const sold = computeAssetMetrics(
      {
        purchasePriceCents: 500000,
        resalePriceCents: 350000,
        purchaseDate: "2026-01-01",
        retiredDate: "2026-01-10",
        warrantyUntil: "2026-06-01",
        status: "sold",
      },
      "2026-12-26",
    );

    expect(sold.holdingDays).toBe(10);
    expect(sold.netCostCents).toBe(150000);
    expect(sold.dailyCostCents).toBe(15000);
    expect(sold.warrantyActive).toBe(false);
    expect(sold.warrantyDaysLeft).toBeLessThan(0);

    const profit = computeAssetMetrics(
      {
        purchasePriceCents: 10000,
        resalePriceCents: 18000,
        purchaseDate: "2026-12-20",
        retiredDate: "2026-12-20",
        warrantyUntil: null,
        status: "sold",
      },
      "2026-12-26",
    );
    expect(profit.holdingDays).toBe(1);
    expect(profit.netCostCents).toBe(0);
    expect(profit.dailyCostCents).toBe(0);
    expect(profit.warrantyActive).toBeNull();
    expect(profit.warrantyDaysLeft).toBeNull();
  });
});

describe("assets database integration", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  it("filters assets and summarizes active daily cost & category breakdown", async () => {
    await db.insert(schema.assets).values([
      {
        name: "MacBook Pro M4",
        kind: "long_term",
        status: "in_use",
        category: "数码硬件",
        brand: "Apple",
        purchasePriceCents: 1500000,
        resalePriceCents: null,
        purchaseDate: "2026-12-01",
        warrantyUntil: "2027-01-05",
      },
      {
        name: "降噪耳机",
        kind: "long_term",
        status: "sold",
        category: "数码硬件",
        brand: "Sony",
        purchasePriceCents: 200000,
        resalePriceCents: 120000,
        purchaseDate: "2026-11-01",
        retiredDate: "2026-11-20",
      },
      {
        name: "云盘年度会员",
        kind: "short_term",
        status: "in_use",
        category: "软件订阅",
        purchasePriceCents: 36500,
        purchaseDate: "2026-12-17",
      },
    ]);

    const todayYmd = "2026-12-26";
    const activeOnly = await listAssetsWithMetrics({ status: "in_use", todayYmd }, db);
    expect(activeOnly).toHaveLength(2);

    const searchRes = await listAssetsWithMetrics({ q: "Sony", todayYmd }, db);
    expect(searchRes).toHaveLength(1);
    expect(searchRes[0]?.holdingDays).toBe(20);
    expect(searchRes[0]?.netCostCents).toBe(80000);
    expect(searchRes[0]?.dailyCostCents).toBe(4000);

    const summary = await getAssetsSummary(todayYmd, db);
    expect(summary.totalCount).toBe(3);
    expect(summary.activeCount).toBe(2);
    expect(summary.longTermCount).toBe(2);
    expect(summary.shortTermCount).toBe(1);
    expect(summary.totalPurchaseCents).toBe(1736500);
    expect(summary.activePurchaseCents).toBe(1536500);
    expect(summary.totalResaleCents).toBe(120000);
    expect(summary.totalNetCostCents).toBe(1616500);
    expect(summary.expiringWarrantyCount).toBe(1); // 2027-01-05 is +10 days from 2026-12-26
    expect(summary.byCategory[0]?.category).toBe("数码硬件");
    expect(summary.byCategory[0]?.count).toBe(2);
  });

  it("supports custom kinds, categories, statuses, active summary accounting, and atomic migrations", async () => {
    await saveAssetConfig(DEFAULT_ASSET_CONFIG, db);

    // Add custom kind, category, and custom status (countsAsActive = true)
    await mutateAssetConfig({ action: "addKind", label: "摄影收藏" }, db);
    await mutateAssetConfig({ action: "addCategory", name: "胶片相机" }, db);
    await mutateAssetConfig(
      { action: "addStatus", label: "外借中", tone: "purple", countsAsActive: true },
      db,
    );

    const [leica] = await db
      .insert(schema.assets)
      .values({
        name: "Leica M6",
        kind: "摄影收藏",
        status: "外借中",
        category: "胶片相机",
        purchasePriceCents: 2000000,
        purchaseDate: "2026-12-20",
      })
      .returning();
    expect(leica.kind).toBe("摄影收藏");
    expect(leica.status).toBe("外借中");

    // Verify custom active status counts into activeCount / activePurchaseCents
    const summaryWithLent = await getAssetsSummary("2026-12-26", db);
    expect(summaryWithLent.activeCount).toBe(3); // 2 earlier in_use + Leica 外借中
    expect(summaryWithLent.activePurchaseCents).toBe(1536500 + 2000000);

    // Update status to countsAsActive = false -> activeCount drops to 2
    await mutateAssetConfig(
      {
        action: "updateStatus",
        value: "外借中",
        label: "外借已登记",
        tone: "orange",
        countsAsActive: false,
      },
      db,
    );
    const summaryAfterInactive = await getAssetsSummary("2026-12-26", db);
    expect(summaryAfterInactive.activeCount).toBe(2);

    // Rename category & verify asset updates
    await mutateAssetConfig(
      { action: "renameCategory", from: "胶片相机", to: "摄影器材" },
      db,
    );
    const movedCat = await listAssetsWithMetrics({ category: "摄影器材", todayYmd: "2026-12-26" }, db);
    expect(movedCat.some((i) => i.name === "Leica M6")).toBe(true);

    // Delete custom kind & status with migration back to long_term / in_use
    await mutateAssetConfig(
      { action: "deleteKind", value: "摄影收藏", migrateTo: "long_term" },
      db,
    );
    const afterStatusDelete = await mutateAssetConfig(
      { action: "deleteStatus", value: "外借中", migrateTo: "in_use" },
      db,
    );
    expect(afterStatusDelete.config.kinds.some((k) => k.value === "摄影收藏")).toBe(false);
    expect(afterStatusDelete.config.statuses.some((s) => s.value === "外借中")).toBe(false);

    const bundle = await getAssetConfigWithUsage(db);
    expect(bundle.unmanagedKinds).toEqual([]);
    expect(bundle.unmanagedStatuses).toEqual([]);
  });
});
