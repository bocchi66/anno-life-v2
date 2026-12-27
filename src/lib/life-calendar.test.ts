import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { getLifeCalendarMonth } from "./life-calendar";

describe("getLifeCalendarMonth full-system aggregation", () => {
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

  it("aggregates archive logs, deduplicated milestones, tasks, memos, docs, habits, finance, assets, health, and focus", async () => {
    // 1. Archive: item A with log on startedAt (deduplicates start milestone) and separate finishedAt milestone
    const [gameItem] = await db
      .insert(schema.items)
      .values({ type: "game", title: "只狼：影逝二度" })
      .returning();
    const [gameEntry] = await db
      .insert(schema.entries)
      .values({
        itemId: gameItem.id,
        status: "completed",
        rating: "9.5",
        startedAt: "2026-12-05",
        finishedAt: "2026-12-12",
      })
      .returning();
    await db.insert(schema.logs).values({
      entryId: gameEntry.id,
      kind: "watch",
      occurredAt: new Date("2026-12-05T12:30:00+08:00"),
      durationMin: 90,
      content: "击败弦一郎",
    });
    await db.insert(schema.reviews).values({
      entryId: gameEntry.id,
      title: "打铁巅峰",
      body: "节奏极佳",
      ratingSnapshot: "9.5",
      createdAt: new Date("2026-12-12T20:00:00+08:00"),
    });

    // 2. Tasks: done + due
    await db.insert(schema.tasks).values([
      {
        title: "整理周报",
        status: "done",
        priority: "p1",
        completedAt: new Date("2026-12-05T18:00:00+08:00"),
      },
      {
        title: "缴纳水电费",
        status: "todo",
        priority: "p2",
        dueDate: "2026-12-08",
      },
    ]);

    // 3. Memo & Document
    await db.insert(schema.memos).values({
      content: "测试人生日历 Memo #总结",
      tags: ["总结"],
      createdAt: new Date("2026-12-05T09:15:00+08:00"),
    });
    await db.insert(schema.documents).values({
      title: "个人原则清单",
      category: "底层逻辑",
      content: "持续复盘",
      updatedAt: new Date("2026-12-10T10:00:00+08:00"),
    });

    // 4. Habit + log
    const [habit] = await db
      .insert(schema.habits)
      .values({ title: "早起拉伸", frequencyType: "daily" })
      .returning();
    await db.insert(schema.habitLogs).values({
      habitId: habit.id,
      logDate: "2026-12-05",
      count: 1,
    });

    // 5. Periodic Review
    await db.insert(schema.periodicReviews).values({
      periodType: "weekly",
      periodKey: "2026-W49",
      startDate: "2026-11-30",
      endDate: "2026-12-06",
      title: "2026 第49周复盘",
      updatedAt: new Date("2026-12-06T21:00:00+08:00"),
    });

    // 6. Finance + Asset
    await db.insert(schema.financeTransactions).values({
      txType: "expense",
      amountCents: 4250,
      category: "餐饮",
      accountName: "微信支付",
      occurredOn: "2026-12-05",
    });
    await db.insert(schema.assets).values({
      name: "Keychron 键盘",
      kind: "long_term",
      category: "数码硬件",
      purchasePriceCents: 59900,
      purchaseDate: "2026-12-09",
    });

    // 7. Health (bodyMetric + workoutLog)
    await db.insert(schema.bodyMetrics).values({
      recordedOn: "2026-12-05",
      weightKg: "68.50",
    });
    await db.insert(schema.workoutLogs).values({
      workoutDate: "2026-12-11",
      title: "胸背力量训练",
      durationMin: 45,
    });

    // 8. Focus session + adjacent month event (must not inflate December monthly totals)
    await db.insert(schema.focusSessions).values([
      {
        title: "深度编码",
        plannedMin: 25,
        durationMin: 25,
        status: "completed",
        coinsEarned: 25,
        startedAt: new Date("2026-12-05T14:00:00+08:00"),
        endedAt: new Date("2026-12-05T14:25:00+08:00"),
      },
      {
        title: "跨月记录不应计入12月统计",
        plannedMin: 25,
        durationMin: 25,
        status: "completed",
        coinsEarned: 25,
        startedAt: new Date("2026-11-30T15:00:00+08:00"),
        endedAt: new Date("2026-11-30T15:25:00+08:00"),
      },
    ]);

    const res = await getLifeCalendarMonth("2026-12", db);
    expect(res.month).toBe("2026-12");

    // 2026-12-05 had log so startedAt milestone must be deduplicated
    const dec5 = res.events.filter((e) => e.date === "2026-12-05");
    expect(dec5.some((e) => e.id.startsWith("archive-log-"))).toBe(true);
    expect(dec5.some((e) => e.id.startsWith("archive-start-"))).toBe(false);
    expect(dec5.map((e) => e.category)).toEqual(
      expect.arrayContaining(["archive", "tasks", "memos", "habits", "finance", "health", "focus"]),
    );

    // 2026-12-12 had no log so finishedAt milestone + review both appear
    const dec12 = res.events.filter((e) => e.date === "2026-12-12");
    expect(dec12.some((e) => e.id.startsWith("archive-finish-"))).toBe(true);
    expect(dec12.some((e) => e.id.startsWith("archive-review-"))).toBe(true);

    // Adjacent 2026-11-30 event is included in grid events (Monday 2026-11-30 starts the Dec 2026 grid)
    // but excluded from December month-level countsByCategory.
    expect(res.events.some((e) => e.date === "2026-11-30")).toBe(true);
    expect(res.countsByCategory.focus).toBe(1);
    expect(res.countsByCategory.archive).toBe(3); // 1 log + 1 review + 1 finishedAt milestone
    expect(res.countsByCategory.tasks).toBe(2);
    expect(res.countsByCategory.memos).toBe(1);
    expect(res.countsByCategory.docs).toBe(1);
    expect(res.countsByCategory.habits).toBe(1);
    expect(res.countsByCategory.reviews).toBe(1);
    expect(res.countsByCategory.finance).toBe(1);
    expect(res.countsByCategory.assets).toBe(1);
    expect(res.countsByCategory.health).toBe(2);
    expect(res.totalEvents).toBe(14);
    expect(res.activeDaysCount).toBe(7);
  });
});
