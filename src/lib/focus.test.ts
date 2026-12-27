import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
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

describe("calculateFocusCoins", () => {
  it("awards 1 coin per completed minute and 50% for >=10m aborted sessions", () => {
    expect(calculateFocusCoins(25, "completed")).toBe(25);
    expect(calculateFocusCoins(1, "completed")).toBe(1);
    expect(calculateFocusCoins(0, "completed")).toBe(1);
    expect(calculateFocusCoins(9, "aborted")).toBe(0);
    expect(calculateFocusCoins(10, "aborted")).toBe(5);
    expect(calculateFocusCoins(25, "aborted")).toBe(12);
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
  });
});
