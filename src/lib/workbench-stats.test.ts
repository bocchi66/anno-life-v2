import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { getWorkbenchYearStats } from "./workbench-stats";

describe("workbench global year stats", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;

    // 2026 records across all dimensions + 2025 decoy records for strict year isolation
    await db.insert(schema.tasks).values([
      {
        title: "任务 A",
        status: "done",
        priority: "p1",
        createdAt: new Date("2026-03-01T10:00:00+08:00"),
        completedAt: new Date("2026-03-02T10:00:00+08:00"),
      },
      {
        title: "任务 B",
        status: "todo",
        priority: "p2",
        createdAt: new Date("2026-03-03T10:00:00+08:00"),
      },
      {
        title: "2025 任务",
        status: "done",
        priority: "p1",
        createdAt: new Date("2025-12-20T10:00:00+08:00"),
        completedAt: new Date("2025-12-20T12:00:00+08:00"),
      },
    ]);

    const [habit] = await db
      .insert(schema.habits)
      .values({ title: "跑步", frequencyType: "daily", targetPerPeriod: 1, unit: "次" })
      .returning();

    await db.insert(schema.habitLogs).values([
      { habitId: habit.id, logDate: "2026-03-02", count: 1 },
      { habitId: habit.id, logDate: "2026-03-03", count: 2 },
      { habitId: habit.id, logDate: "2026-03-04", count: 1 },
      { habitId: habit.id, logDate: "2025-12-31", count: 5 },
    ]);

    await db.insert(schema.focusSessions).values([
      {
        title: "深度写作",
        plannedMin: 50,
        durationMin: 50,
        status: "completed",
        coinsEarned: 20,
        startedAt: new Date("2026-03-02T14:00:00+08:00"),
        endedAt: new Date("2026-03-02T14:50:00+08:00"),
      },
      {
        title: "去年专注",
        plannedMin: 30,
        durationMin: 30,
        status: "completed",
        coinsEarned: 10,
        startedAt: new Date("2025-11-01T10:00:00+08:00"),
        endedAt: new Date("2025-11-01T10:30:00+08:00"),
      },
    ]);

    await db.insert(schema.memos).values([
      {
        content: "#阅读 读完一章",
        tags: ["阅读", "思考"],
        createdAt: new Date("2026-03-02T20:00:00+08:00"),
      },
      {
        content: "#阅读 笔记二",
        tags: ["阅读"],
        createdAt: new Date("2026-04-01T20:00:00+08:00"),
      },
    ]);

    await db.insert(schema.documents).values({
      title: "年度规划",
      category: "思考",
      content: "内容",
      updatedAt: new Date("2026-03-02T21:00:00+08:00"),
    });

    await db.insert(schema.financeTransactions).values([
      { txType: "income", amountCents: 100000, category: "薪资", occurredOn: "2026-03-02" },
      { txType: "expense", amountCents: 25000, category: "餐饮", occurredOn: "2026-03-02" },
      { txType: "expense", amountCents: 15000, category: "书籍", occurredOn: "2026-04-01" },
      { txType: "expense", amountCents: 99900, category: "去年", occurredOn: "2025-10-01" },
    ]);

    await db.insert(schema.assets).values([
      {
        name: "显示器",
        kind: "long_term",
        status: "in_use",
        category: "数码硬件",
        purchasePriceCents: 200000,
        purchaseDate: "2026-03-05",
      },
      {
        name: "旧手机",
        kind: "long_term",
        status: "sold",
        category: "数码硬件",
        purchasePriceCents: 300000,
        purchaseDate: "2025-05-01",
      },
    ]);

    await db.insert(schema.workoutLogs).values({
      workoutDate: "2026-03-02",
      title: "力量训练",
      durationMin: 60,
      calories: 400,
    });

    await db.insert(schema.bodyMetrics).values({
      recordedOn: "2026-03-02",
      weightKg: "68.00",
      sleepHours: "7.5",
    });

    await db.insert(schema.goals).values([
      {
        title: "目标完成",
        status: "completed",
        progress: 100,
        completedAt: new Date("2026-03-02T12:00:00+08:00"),
      },
      {
        title: "目标进行中",
        status: "active",
        progress: 60,
      },
    ]);

    await db.insert(schema.projects).values({
      title: "工作台升级",
      status: "completed",
      completedAt: new Date("2026-03-03T12:00:00+08:00"),
    });

    await db.insert(schema.periodicReviews).values({
      periodType: "monthly",
      periodKey: "2026-03",
      startDate: "2026-03-01",
      endDate: "2026-03-31",
      title: "三月复盘",
      rating: 5,
    });

    const [item] = await db
      .insert(schema.items)
      .values({ title: "星际穿越", type: "movie", genres: [] })
      .returning();
    const [entry] = await db
      .insert(schema.entries)
      .values({
        itemId: item.id,
        status: "completed",
        finishedAt: "2026-03-02",
        rating: "9.5",
        totalTimeMin: 169,
      })
      .returning();
    await db.insert(schema.logs).values({
      entryId: entry.id,
      kind: "watch",
      occurredAt: new Date("2026-03-02T22:00:00+08:00"),
      durationMin: 169,
    });
  });

  afterAll(async () => {
    await client.close();
  });

  it("aggregates exact yearly metrics with strict year isolation across all 8 dimensions", async () => {
    const stats = await getWorkbenchYearStats(2026, db);

    expect(stats.year).toBe(2026);
    expect(stats.tasks.completed).toBe(1);
    expect(stats.tasks.created).toBe(2);
    expect(stats.tasks.openNow).toBe(1);
    expect(stats.tasks.byPriority.p1).toBe(1);
    expect(stats.tasks.monthlyCompleted[2]).toBe(1); // March = index 2

    expect(stats.habits.checkIns).toBe(4);
    expect(stats.habits.activeHabits).toBe(1);
    expect(stats.habits.activeDays).toBe(3);
    expect(stats.habits.topHabits[0]?.count).toBe(4);

    expect(stats.focus.sessions).toBe(1);
    expect(stats.focus.totalMin).toBe(50);
    expect(stats.focus.coinsEarned).toBe(20);

    expect(stats.notes.memos).toBe(2);
    expect(stats.notes.docsUpdated).toBe(1);
    expect(stats.notes.topTags[0]).toEqual({ tag: "阅读", count: 2 });

    expect(stats.finance.incomeCents).toBe(100000);
    expect(stats.finance.expenseCents).toBe(40000);
    expect(stats.finance.netCents).toBe(60000);
    expect(stats.finance.txCount).toBe(3);
    expect(stats.finance.topExpenseCategories[0]).toEqual({ category: "餐饮", amountCents: 25000 });

    expect(stats.health.workouts).toBe(1);
    expect(stats.health.workoutMin).toBe(60);
    expect(stats.health.calories).toBe(400);
    expect(stats.health.avgWeightKg).toBe(68);
    expect(stats.health.avgSleepHours).toBe(7.5);

    expect(stats.growth.goalsCompleted).toBe(1);
    expect(stats.growth.activeGoals).toBe(1);
    expect(stats.growth.activeGoalsAvgProgress).toBe(60);
    expect(stats.growth.projectsCompleted).toBe(1);
    expect(stats.growth.reviewsCount).toBe(1);
    expect(stats.growth.reviewsAvgRating).toBe(5);

    expect(stats.assets.purchasedCount).toBe(1);
    expect(stats.assets.purchasedCents).toBe(200000);
    expect(stats.assets.inUseCount).toBe(1);
    expect(stats.assets.inUseCents).toBe(200000);

    expect(stats.archive.completedThisYear.movies).toBe(1);
    expect(stats.archive.totalCompletedThisYear).toBe(1);
    expect(stats.archive.logCount).toBe(1);

    // 2026-03-01 (review), 03-02, 03-03, 03-04, 03-05 -> 5 consecutive days! + 04-01 -> 6 active days total
    expect(stats.activeDays).toBe(6);
    expect(stats.longestStreak).toBe(5);
    expect(stats.busiestMonth?.month).toBe(3);
  });
});
