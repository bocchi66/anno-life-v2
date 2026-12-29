import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  DEFAULT_FOCUS_COIN_CONFIG,
  normalizeFocusCoinConfig,
  parseFocusCoinConfig,
} from "./focus-config";
import {
  FocusServiceError,
  adjustCoins,
  calculateFocusCoins,
  createShopReward,
  getCoinBalance,
  getFocusOverview,
  listCoinLedger,
  recordFocusSession,
  redeemShopReward,
} from "./focus";
import { getFocusCoinConfig, saveFocusCoinConfig } from "./settings";

describe("calculateFocusCoins & focus-config", () => {
  it("normalizes invalid/out-of-bounds focus coin configs", () => {
    expect(parseFocusCoinConfig("")).toEqual(DEFAULT_FOCUS_COIN_CONFIG);
    expect(parseFocusCoinConfig("bad-json")).toEqual(DEFAULT_FOCUS_COIN_CONFIG);
    expect(
      normalizeFocusCoinConfig({
        coinsPerMinute: 999,
        minMinutesForCoins: 0,
        abortedCoinRatioPercent: 120,
      }),
    ).toEqual({
      coinsPerMinute: 100,
      minMinutesForCoins: 1,
      abortedCoinRatioPercent: 100,
    });
  });

  it("awards coins respecting unified minimum threshold, rate per minute, and aborted ratio", () => {
    // Default config: min=10m, 1 coin/min, aborted 50%
    expect(calculateFocusCoins(25, "completed")).toBe(25);
    expect(calculateFocusCoins(10, "completed")).toBe(10);
    expect(calculateFocusCoins(9, "completed")).toBe(0);
    expect(calculateFocusCoins(9, "aborted")).toBe(0);
    expect(calculateFocusCoins(10, "aborted")).toBe(5);
    expect(calculateFocusCoins(25, "aborted")).toBe(12);

    // Custom config: 3 coins/min, min 15m, aborted 0% / 100%
    expect(
      calculateFocusCoins(14, "completed", {
        coinsPerMinute: 3,
        minMinutesForCoins: 15,
        abortedCoinRatioPercent: 50,
      }),
    ).toBe(0);
    expect(
      calculateFocusCoins(20, "completed", {
        coinsPerMinute: 3,
        minMinutesForCoins: 15,
        abortedCoinRatioPercent: 0,
      }),
    ).toBe(60);
    expect(
      calculateFocusCoins(20, "aborted", {
        coinsPerMinute: 3,
        minMinutesForCoins: 15,
        abortedCoinRatioPercent: 0,
      }),
    ).toBe(0);
    expect(
      calculateFocusCoins(20, "aborted", {
        coinsPerMinute: 3,
        minMinutesForCoins: 15,
        abortedCoinRatioPercent: 100,
      }),
    ).toBe(60);
  });
});

describe("focus & coin shop integration", () => {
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

  it("awards coins on completed sessions, skips short aborted ones, and performs atomic shop redemption", async () => {
    const res1 = await recordFocusSession(
      {
        title: "深度编码",
        plannedMin: 25,
        durationMin: 25,
        status: "completed",
        startedAt: "2026-12-26T09:00:00+08:00",
        endedAt: "2026-12-26T09:25:00+08:00",
      },
      db,
    );
    expect(res1.coinsEarned).toBe(25);
    expect(res1.coinBalance).toBe(25);

    const res2 = await recordFocusSession(
      {
        title: "被打断",
        plannedMin: 25,
        durationMin: 5,
        status: "aborted",
        startedAt: "2026-12-26T10:00:00+08:00",
        endedAt: "2026-12-26T10:05:00+08:00",
      },
      db,
    );
    expect(res2.coinsEarned).toBe(0);
    expect(res2.coinBalance).toBe(25);

    const coffee = await createShopReward(
      {
        title: "冰拿铁",
        description: "犒劳自己一杯咖啡",
        costCoins: 30,
        stock: 1,
      },
      db,
    );

    // Insufficient coins -> 409 and stock remains unchanged
    await expect(redeemShopReward(coffee.id, db)).rejects.toMatchObject({
      code: "INSUFFICIENT_COINS",
      status: 409,
    });
    expect(await getCoinBalance(db)).toBe(25);

    // Manual adjust +10 coins -> balance becomes 35 -> redeem succeeds
    const adjusted = await adjustCoins(
      { delta: 10, reason: "测试补发" },
      db,
    );
    expect(adjusted.coinBalance).toBe(35);

    const redeemed = await redeemShopReward(coffee.id, db);
    expect(redeemed.coinBalance).toBe(5);
    expect(redeemed.reward.stock).toBe(0);
    expect(redeemed.reward.redeemedCount).toBe(1);
    expect(redeemed.ledgerEntry.delta).toBe(-30);

    // Second redeem fails with OUT_OF_STOCK (even if user had coins)
    await adjustCoins({ delta: 50, reason: "再加 50 币" }, db);
    try {
      await redeemShopReward(coffee.id, db);
      throw new Error("expected OUT_OF_STOCK");
    } catch (err) {
      expect(err).toBeInstanceOf(FocusServiceError);
      expect((err as FocusServiceError).code).toBe("OUT_OF_STOCK");
      expect((err as FocusServiceError).status).toBe(409);
    }

    const ledger = await listCoinLedger(20, db);
    expect(ledger).toHaveLength(4); // +25 focus, +10 adjust, -30 redeem, +50 adjust

    const overview = await getFocusOverview("2026-12-26", db);
    expect(overview.summary.coinBalance).toBe(55);
    expect(overview.summary.todayFocusMinutes).toBe(30);
    expect(overview.summary.todaySessionsCount).toBe(2);
    expect(overview.summary.totalCompletedSessions).toBe(1);
    expect(overview.summary.totalCoinsEarnedFromFocus).toBe(25);
    expect(overview.summary.totalCoinsSpent).toBe(30);
    expect(overview.config).toEqual(DEFAULT_FOCUS_COIN_CONFIG);
  });

  it("persists custom coin rules and applies them only to subsequent focus sessions", async () => {
    const balanceBefore = await getCoinBalance(db);

    const saved = await saveFocusCoinConfig(
      {
        coinsPerMinute: 3,
        minMinutesForCoins: 15,
        abortedCoinRatioPercent: 50,
      },
      db,
    );
    expect(saved).toEqual({
      coinsPerMinute: 3,
      minMinutesForCoins: 15,
      abortedCoinRatioPercent: 50,
    });
    expect(await getFocusCoinConfig(db)).toEqual(saved);

    // Historical balance untouched
    expect(await getCoinBalance(db)).toBe(balanceBefore);

    // Below threshold (10m < 15m) -> 0 coins even when completed
    const shortCompleted = await recordFocusSession(
      {
        title: "短时复习",
        plannedMin: 10,
        durationMin: 10,
        status: "completed",
        startedAt: "2026-12-27T09:00:00+08:00",
        endedAt: "2026-12-27T09:10:00+08:00",
      },
      db,
    );
    expect(shortCompleted.coinsEarned).toBe(0);
    expect(shortCompleted.coinBalance).toBe(balanceBefore);

    // Meets threshold (20m >= 15m) completed -> 20 * 3 = 60 coins
    const fullCompleted = await recordFocusSession(
      {
        title: "核心研发",
        plannedMin: 20,
        durationMin: 20,
        status: "completed",
        startedAt: "2026-12-27T10:00:00+08:00",
        endedAt: "2026-12-27T10:20:00+08:00",
      },
      db,
    );
    expect(fullCompleted.coinsEarned).toBe(60);
    expect(fullCompleted.coinBalance).toBe(balanceBefore + 60);

    // Meets threshold (20m >= 15m) aborted -> floor(20 * 3 * 0.5) = 30 coins
    const aborted = await recordFocusSession(
      {
        title: "半途收尾",
        plannedMin: 25,
        durationMin: 20,
        status: "aborted",
        startedAt: "2026-12-27T11:00:00+08:00",
        endedAt: "2026-12-27T11:20:00+08:00",
      },
      db,
    );
    expect(aborted.coinsEarned).toBe(30);
    expect(aborted.coinBalance).toBe(balanceBefore + 90);
  });
});
