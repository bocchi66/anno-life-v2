import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";

describe("M2 workbench schema & migration", () => {
  let client: PGlite;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates all 7 M2 tables via migrations", async () => {
    const res = await client.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'focus_areas',
          'goals',
          'key_results',
          'projects',
          'habits',
          'habit_logs',
          'periodic_reviews'
        )
      ORDER BY table_name
    `);

    expect(res.rows.map((r) => r.table_name)).toEqual([
      "focus_areas",
      "goals",
      "habit_logs",
      "habits",
      "key_results",
      "periodic_reviews",
      "projects",
    ]);
  });

  it("supports focus_areas -> goals -> key_results/projects -> tasks links and safe SET NULL / cascade", async () => {
    const [area] = await db
      .insert(schema.focusAreas)
      .values({ name: "自我提升", color: "#007AFF" })
      .returning();

    const [goal] = await db
      .insert(schema.goals)
      .values({
        areaId: area.id,
        title: "年度阅读与输出",
        timeframe: "2026-Q4",
        progress: 25,
      })
      .returning();

    const [kr] = await db
      .insert(schema.keyResults)
      .values({
        goalId: goal.id,
        title: "读完 24 本书",
        currentValue: "6",
        targetValue: "24",
        unit: "本",
      })
      .returning();
    expect(kr.goalId).toBe(goal.id);

    const [project] = await db
      .insert(schema.projects)
      .values({
        areaId: area.id,
        goalId: goal.id,
        title: "搭建个人工作台 M2",
        status: "active",
      })
      .returning();

    const [task] = await db
      .insert(schema.tasks)
      .values({
        title: "完成 Schema 设计",
        projectId: project.id,
        goalId: goal.id,
      })
      .returning();

    // Delete goal -> key_results cascade, while project.goalId & task.goalId become NULL
    await db.delete(schema.goals).where(eq(schema.goals.id, goal.id));

    const krsLeft = await db
      .select()
      .from(schema.keyResults)
      .where(eq(schema.keyResults.goalId, goal.id));
    expect(krsLeft).toHaveLength(0);

    const [projectAfterGoalDelete] = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    expect(projectAfterGoalDelete?.goalId).toBeNull();

    const [taskAfterGoalDelete] = await db
      .select()
      .from(schema.tasks)
      .where(eq(schema.tasks.id, task.id));
    expect(taskAfterGoalDelete?.goalId).toBeNull();
    expect(taskAfterGoalDelete?.projectId).toBe(project.id);

    // Delete project -> task.projectId becomes NULL
    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));
    const [taskAfterProjectDelete] = await db
      .select()
      .from(schema.tasks)
      .where(eq(schema.tasks.id, task.id));
    expect(taskAfterProjectDelete?.projectId).toBeNull();
  });

  it("supports habits, unique habit_logs cascade, and periodic_reviews snapshots", async () => {
    const [habit] = await db
      .insert(schema.habits)
      .values({
        title: "每日运动 30 分钟",
        frequencyType: "daily",
        targetPerPeriod: 1,
        unit: "分钟",
      })
      .returning();

    await db.insert(schema.habitLogs).values({
      habitId: habit.id,
      logDate: "2026-12-26",
      count: 35,
      note: "慢跑 5 公里",
    });

    await expect(
      db.insert(schema.habitLogs).values({
        habitId: habit.id,
        logDate: "2026-12-26",
        count: 1,
      }),
    ).rejects.toThrow();

    await db.delete(schema.habits).where(eq(schema.habits.id, habit.id));
    const logsLeft = await db
      .select()
      .from(schema.habitLogs)
      .where(eq(schema.habitLogs.habitId, habit.id));
    expect(logsLeft).toHaveLength(0);

    const [review] = await db
      .insert(schema.periodicReviews)
      .values({
        periodType: "weekly",
        periodKey: "2026-W52",
        startDate: "2026-12-21",
        endDate: "2026-12-27",
        title: "2026 第 52 周复盘",
        metricsSnapshot: {
          tasksCompleted: 12,
          tasksCreated: 14,
          habitCheckIns: 6,
          habitTargetTotal: 7,
          memosCreated: 9,
          docsUpdated: 2,
          archiveCompleted: 1,
          archiveLoggedMin: 180,
          activeGoalsAvgProgress: 45,
          projectsCompleted: 1,
          capturedAt: "2026-12-26T13:00:00.000Z",
        },
        rating: 5,
      })
      .returning();
    expect(review.metricsSnapshot?.tasksCompleted).toBe(12);
  });

  it("executes 0007_workbench_m2.sql idempotently on an already migrated DB", async () => {
    const sqlText = fs.readFileSync(
      path.join(process.cwd(), "drizzle", "0007_workbench_m2.sql"),
      "utf8",
    );
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await expect(client.exec(stmt)).resolves.toBeDefined();
    }
  });
});
