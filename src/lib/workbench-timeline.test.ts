import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { listWorkbenchTimeline, workbenchActivityHeatmap } from "./workbench-timeline";

describe("workbench global timeline", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;

    // Seed 1..2 items across every category in 2026-06 + 1 item in 2025
    await db.insert(schema.tasks).values([
      {
        title: "完成时间线测试任务",
        status: "done",
        priority: "p1",
        completedAt: new Date("2026-06-15T10:00:00+08:00"),
      },
      {
        title: "去年的任务",
        status: "done",
        priority: "p3",
        completedAt: new Date("2025-11-10T09:00:00+08:00"),
      },
    ]);

    await db.insert(schema.memos).values({
      content: "第一行闪念内容\n第二行详情",
      tags: ["思考"],
      createdAt: new Date("2026-06-15T09:00:00+08:00"),
    });

    await db.insert(schema.documents).values({
      title: "季度设计文档",
      category: "知识笔记",
      content: "文档正文内容",
      updatedAt: new Date("2026-06-14T18:00:00+08:00"),
    });

    const [habit] = await db
      .insert(schema.habits)
      .values({ title: "晨间阅读", frequencyType: "daily", targetPerPeriod: 1, unit: "次" })
      .returning();

    await db.insert(schema.habitLogs).values({
      habitId: habit.id,
      logDate: "2026-06-15",
      count: 2,
      createdAt: new Date("2026-06-15T08:00:00+08:00"),
    });

    await db.insert(schema.financeTransactions).values({
      txType: "expense",
      amountCents: 3800,
      category: "餐饮",
      occurredOn: "2026-06-15",
      occurredAt: new Date("2026-06-15T12:30:00+08:00"),
    });

    await db.insert(schema.assets).values({
      name: "机械键盘",
      kind: "long_term",
      status: "in_use",
      category: "数码硬件",
      purchasePriceCents: 59900,
      purchaseDate: "2026-06-13",
    });

    await db.insert(schema.workoutLogs).values({
      workoutDate: "2026-06-15",
      title: "慢跑",
      durationMin: 40,
      calories: 320,
    });

    await db.insert(schema.bodyMetrics).values({
      recordedOn: "2026-06-12",
      weightKg: "65.50",
    });

    await db.insert(schema.focusSessions).values({
      title: "深度编码",
      plannedMin: 25,
      durationMin: 25,
      status: "completed",
      coinsEarned: 10,
      startedAt: new Date("2026-06-15T14:00:00+08:00"),
      endedAt: new Date("2026-06-15T14:25:00+08:00"),
    });

    await db.insert(schema.goals).values({
      title: "完成全栈重构",
      status: "completed",
      progress: 100,
      completedAt: new Date("2026-06-11T16:00:00+08:00"),
    });

    await db.insert(schema.projects).values({
      title: "个人工作台上线",
      status: "completed",
      completedAt: new Date("2026-06-10T16:00:00+08:00"),
    });

    await db.insert(schema.periodicReviews).values({
      periodType: "weekly",
      periodKey: "2026-W24",
      startDate: "2026-06-08",
      endDate: "2026-06-14",
      title: "第 24 周复盘",
    });

    const [item] = await db
      .insert(schema.items)
      .values({ title: "海街日记", type: "movie", genres: [] })
      .returning();
    const [entry] = await db
      .insert(schema.entries)
      .values({ itemId: item.id, status: "completed", finishedAt: "2026-06-15" })
      .returning();
    await db.insert(schema.logs).values({
      entryId: entry.id,
      kind: "watch",
      occurredAt: new Date("2026-06-15T20:00:00+08:00"),
      durationMin: 127,
      content: "很治愈",
    });
  });

  afterAll(async () => {
    await client.close();
  });

  it("aggregates all workbench + archive categories sorted descending and supports filters/pagination", async () => {
    const all = await listWorkbenchTimeline({ filter: "all", page: 1, pageSize: 50 }, db);
    expect(all.total).toBe(14);
    expect(all.categoryCounts).toEqual({
      tasks: 2,
      notes: 2,
      habits: 1,
      finance: 1,
      assets: 1,
      health: 2,
      focus: 1,
      growth: 3,
      archive: 1,
    });
    expect(all.rows[0]?.ymd).toBe("2026-06-15");

    // Verify chronological descending order
    for (let i = 1; i < all.rows.length; i += 1) {
      expect(all.rows[i - 1]!.occurredAt >= all.rows[i]!.occurredAt).toBe(true);
    }

    const workbenchOnly = await listWorkbenchTimeline({ filter: "workbench", page: 1, pageSize: 50 }, db);
    expect(workbenchOnly.total).toBe(13);
    expect(workbenchOnly.rows.some((r) => r.category === "archive")).toBe(false);

    const year2026 = await listWorkbenchTimeline({ filter: "all", year: 2026, page: 1, pageSize: 5 }, db);
    expect(year2026.total).toBe(13);
    expect(year2026.rows).toHaveLength(5);

    const financeOnly = await listWorkbenchTimeline({ filter: "finance", page: 1, pageSize: 20 }, db);
    expect(financeOnly.total).toBe(1);
    expect(financeOnly.rows[0]?.meta).toBe("-¥38");
  });

  it("computes annual activity heatmap across all modules with counts and minutes", async () => {
    const heatmap = await workbenchActivityHeatmap(2026, "all", db);
    const day15 = heatmap.find((d) => d.date === "2026-06-15");
    expect(day15).toBeDefined();
    // 1 task + 1 memo + 2 habit count + 1 finance + 1 workout + 1 focus + 1 archive = 8
    expect(day15?.count).toBe(8);
    // 40 workout + 25 focus + 127 archive = 192 minutes
    expect(day15?.minutes).toBe(192);
  });
});
