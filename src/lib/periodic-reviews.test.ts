import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  computeReviewMetricsSnapshot,
  createOrGetPeriodicReview,
  getCurrentPeriodKey,
  listPeriodicReviews,
  refreshReviewMetrics,
  resolvePeriodBounds,
} from "./periodic-reviews";

describe("period bounds & key resolution", () => {
  it("resolves ISO weeks, months (incl. leap Feb), quarters, and years accurately", () => {
    expect(resolvePeriodBounds("weekly", "2026-W52")).toEqual({
      startDate: "2026-12-21",
      endDate: "2026-12-27",
      defaultTitle: "2026 年第 52 周复盘",
    });

    expect(resolvePeriodBounds("monthly", "2024-02")).toEqual({
      startDate: "2024-02-01",
      endDate: "2024-02-29",
      defaultTitle: "2024 年 2 月复盘",
    });

    expect(resolvePeriodBounds("quarterly", "2026-Q4")).toEqual({
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      defaultTitle: "2026 年 Q4 季度复盘",
    });

    expect(resolvePeriodBounds("yearly", "2026")).toEqual({
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      defaultTitle: "2026 年度复盘",
    });

    expect(getCurrentPeriodKey("weekly", "2026-12-26")).toBe("2026-W52");
    expect(getCurrentPeriodKey("monthly", "2026-12-26")).toBe("2026-12");
    expect(getCurrentPeriodKey("quarterly", "2026-12-26")).toBe("2026-Q4");
    expect(getCurrentPeriodKey("yearly", "2026-12-26")).toBe("2026");

    // 2025 only has 52 ISO weeks
    expect(() => resolvePeriodBounds("weekly", "2025-W53")).toThrow(/格式不合法/);
    expect(() => resolvePeriodBounds("monthly", "2026-13")).toThrow(/格式不合法/);
  });
});

describe("periodic reviews aggregation & idempotency", () => {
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

  it("aggregates tasks, habits, memos, docs, archive, goals, and projects into snapshots", async () => {
    const inPeriod = new Date("2026-12-23T10:00:00.000Z");

    await db.insert(schema.tasks).values([
      {
        title: "周内完成任务",
        status: "done",
        completedAt: inPeriod,
        createdAt: inPeriod,
      },
      {
        title: "周内未完成任务",
        status: "todo",
        createdAt: inPeriod,
      },
    ]);

    const [habit] = await db
      .insert(schema.habits)
      .values({ title: "每日阅读", frequencyType: "daily", targetPerPeriod: 1 })
      .returning();
    await db.insert(schema.habitLogs).values([
      { habitId: habit.id, logDate: "2026-12-22", count: 1 },
      { habitId: habit.id, logDate: "2026-12-24", count: 1 },
    ]);

    await db.insert(schema.memos).values({
      content: "周复盘素材 #思考",
      tags: ["思考"],
      createdAt: inPeriod,
    });

    await db.insert(schema.documents).values({
      title: "长期原则",
      category: "底层逻辑",
      content: "内容",
      updatedAt: inPeriod,
    });

    const [item] = await db
      .insert(schema.items)
      .values({ type: "book", title: "测试读物" })
      .returning();
    const [entry] = await db
      .insert(schema.entries)
      .values({
        itemId: item.id,
        status: "completed",
        finishedAt: "2026-12-25",
      })
      .returning();
    await db.insert(schema.logs).values({
      entryId: entry.id,
      kind: "read_session",
      occurredAt: inPeriod,
      durationMin: 95,
    });

    await db.insert(schema.goals).values({
      title: "Q4 目标",
      status: "active",
      progress: 80,
    });

    await db.insert(schema.projects).values({
      title: "交付项目",
      status: "completed",
      completedAt: inPeriod,
    });

    const first = await createOrGetPeriodicReview(
      { periodType: "weekly", periodKey: "2026-W52" },
      db,
    );
    expect(first.created).toBe(true);
    expect(first.review.metricsSnapshot).toMatchObject({
      tasksCompleted: 1,
      tasksCreated: 2,
      habitCheckIns: 2,
      habitTargetTotal: 7,
      memosCreated: 1,
      docsUpdated: 1,
      archiveCompleted: 1,
      archiveLoggedMin: 95,
      activeGoalsAvgProgress: 80,
      projectsCompleted: 1,
    });

    // Idempotent second call for same periodType + periodKey
    const second = await createOrGetPeriodicReview(
      { periodType: "weekly", periodKey: "2026-W52" },
      db,
    );
    expect(second.created).toBe(false);
    expect(second.review.id).toBe(first.review.id);

    // Add another task completion and refresh snapshot
    await db.insert(schema.tasks).values({
      title: "补充完成任务",
      status: "done",
      completedAt: new Date("2026-12-26T08:00:00.000Z"),
      createdAt: new Date("2026-12-26T07:00:00.000Z"),
    });

    const refreshed = await refreshReviewMetrics(first.review.id, db);
    expect(refreshed?.metricsSnapshot?.tasksCompleted).toBe(2);
    expect(refreshed?.metricsSnapshot?.tasksCreated).toBe(3);

    const directSnap = await computeReviewMetricsSnapshot("2026-12-21", "2026-12-27", db);
    expect(directSnap.tasksCompleted).toBe(2);

    const list = await listPeriodicReviews("weekly", db);
    expect(list).toHaveLength(1);
  });

  it("counts early-morning +08:00 completions in the local day review and handles concurrent creation idempotently", async () => {
    await db.insert(schema.tasks).values({
      title: "凌晨一点半任务",
      status: "done",
      dueDate: "2026-12-28",
      completedAt: new Date("2026-12-28T01:30:00+08:00"),
      createdAt: new Date("2026-12-28T01:00:00+08:00"),
    });

    const snapLocal = await computeReviewMetricsSnapshot("2026-12-28", "2026-12-28", db, "+08:00");
    expect(snapLocal.tasksCompleted).toBe(1);
    expect(snapLocal.tasksCreated).toBe(1);

    const [a, b] = await Promise.all([
      createOrGetPeriodicReview({ periodType: "monthly", periodKey: "2026-12" }, db),
      createOrGetPeriodicReview({ periodType: "monthly", periodKey: "2026-12" }, db),
    ]);
    expect(a.review.id).toBe(b.review.id);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
  });
});
