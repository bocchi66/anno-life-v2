import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { formatGoalProjectDateRange } from "@/features/goals/types";
import {
  goalCreateSchema,
  goalUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
} from "./validation";
import {
  computeWeightedGoalProgress,
  getGoalWithDetails,
  getProjectDetail,
  listFocusAreas,
  listProjectsWithStats,
  recalculateGoalProgress,
} from "./goals";
import { listTasksWithSubtasks } from "./tasks";

describe("computeWeightedGoalProgress", () => {
  it("computes weighted progress for increasing, decreasing, clamped, and equal bounds", () => {
    expect(computeWeightedGoalProgress([])).toBe(0);

    expect(
      computeWeightedGoalProgress([
        { startValue: 0, currentValue: 12, targetValue: 24, weight: 2 }, // 50% * 2
        { startValue: 75, currentValue: 71.5, targetValue: 68, weight: 1 }, // 50% * 1
      ]),
    ).toBe(50);

    // Clamps out-of-range values to [0, 100]
    expect(
      computeWeightedGoalProgress([
        { startValue: 0, currentValue: 150, targetValue: 100, weight: 1 },
        { startValue: 10, currentValue: 5, targetValue: 20, weight: 1 },
      ]),
    ).toBe(50);

    // Equal start/target
    expect(
      computeWeightedGoalProgress([
        { startValue: 10, currentValue: 10, targetValue: 10, weight: 1 },
      ]),
    ).toBe(100);
  });
});

describe("goals, key results, and projects database integration", () => {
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

  it("recalculates weighted goal progress and aggregates projects with linked tasks", async () => {
    const [area] = await db
      .insert(schema.focusAreas)
      .values({ name: "核心能力", color: "#007AFF" })
      .returning();

    const areas = await listFocusAreas(false, db);
    expect(areas.some((a) => a.id === area.id)).toBe(true);

    const [goal] = await db
      .insert(schema.goals)
      .values({
        areaId: area.id,
        title: "完成工作台演进",
        timeframe: "2026-Q4",
      })
      .returning();

    const [kr1] = await db
      .insert(schema.keyResults)
      .values({
        goalId: goal.id,
        title: "交付模块数",
        startValue: "0",
        currentValue: "2",
        targetValue: "4",
        unit: "个",
        weight: 2,
      })
      .returning();

    const [kr2] = await db
      .insert(schema.keyResults)
      .values({
        goalId: goal.id,
        title: "测试覆盖率",
        startValue: "0",
        currentValue: "80",
        targetValue: "80",
        unit: "%",
        weight: 1,
      })
      .returning();

    // (50*2 + 100*1) / 3 = 67
    const updatedGoal = await recalculateGoalProgress(goal.id, db);
    expect(updatedGoal?.progress).toBe(67);

    // Delete kr2 -> only kr1 (50%) remains
    await db.delete(schema.keyResults).where(eq(schema.keyResults.id, kr2.id));
    const afterDeleteKr = await recalculateGoalProgress(goal.id, db);
    expect(afterDeleteKr?.progress).toBe(50);

    // Link project + tasks
    const [project] = await db
      .insert(schema.projects)
      .values({
        areaId: area.id,
        goalId: goal.id,
        title: "M2 目标与项目系统",
        status: "active",
      })
      .returning();

    await db.insert(schema.tasks).values([
      { title: "完成 API", status: "done", projectId: project.id, goalId: goal.id },
      { title: "完成前端页面", status: "todo", projectId: project.id, goalId: goal.id },
      { title: "已取消不计入", status: "cancelled", projectId: project.id, goalId: goal.id },
    ]);

    const projectsList = await listProjectsWithStats({ goalId: goal.id }, db);
    expect(projectsList).toHaveLength(1);
    expect(projectsList[0]?.taskStats).toEqual({
      total: 2,
      done: 1,
      open: 1,
      progress: 50,
    });

    const detail = await getProjectDetail(project.id, db);
    expect(detail?.tasks).toHaveLength(3);
    expect(detail?.goal?.title).toBe("完成工作台演进");

    const goalDetail = await getGoalWithDetails(goal.id, db);
    expect(goalDetail?.projectCount).toBe(1);
    expect(goalDetail?.taskTotal).toBe(2);
    expect(goalDetail?.taskDone).toBe(1);
    expect(goalDetail?.keyResults.map((k) => k.id)).toEqual([kr1.id]);

    const filteredByProject = await listTasksWithSubtasks({ projectId: project.id }, db);
    expect(filteredByProject).toHaveLength(3);
  });

  it("supports long-term goals and projects with schema validation and date range formatting", async () => {
    expect(formatGoalProjectDateRange("2026-12-30", null, true)).toBe("2026-12-30 → 长期");
    expect(formatGoalProjectDateRange(null, null, true)).toBe("长期进行");
    expect(formatGoalProjectDateRange("2026-01-01", "2026-12-31", false)).toBe(
      "2026-01-01 → 2026-12-31",
    );
    expect(formatGoalProjectDateRange(null, "2026-12-31", false)).toBe("截止 2026-12-31");
    expect(formatGoalProjectDateRange("2026-01-01", null, false)).toBe("开始 2026-01-01");
    expect(formatGoalProjectDateRange(null, null, false)).toBeNull();

    // Long-term validation skips end-before-start check, whereas fixed dates still enforce it
    expect(
      goalCreateSchema.parse({
        title: "终身学习计划",
        startDate: "2026-12-30",
        targetDate: null,
        isLongTerm: true,
      }),
    ).toMatchObject({ isLongTerm: true, targetDate: null });

    expect(
      projectCreateSchema.parse({
        title: "个人知识库维护",
        startDate: "2026-12-30",
        dueDate: null,
        isLongTerm: true,
      }),
    ).toMatchObject({ isLongTerm: true, dueDate: null });

    expect(() =>
      goalCreateSchema.parse({
        title: "非法日期目标",
        startDate: "2026-12-30",
        targetDate: "2026-12-01",
        isLongTerm: false,
      }),
    ).toThrow();

    expect(() =>
      projectUpdateSchema.parse({
        startDate: "2026-12-30",
        dueDate: "2026-12-01",
        isLongTerm: false,
      }),
    ).toThrow();

    expect(
      goalUpdateSchema.parse({
        targetDate: null,
        isLongTerm: true,
      }),
    ).toMatchObject({ isLongTerm: true, targetDate: null });

    const [ltGoal] = await db
      .insert(schema.goals)
      .values({
        title: "长期健康管理",
        startDate: "2026-01-01",
        targetDate: null,
        isLongTerm: true,
      })
      .returning();
    const [ltProject] = await db
      .insert(schema.projects)
      .values({
        goalId: ltGoal.id,
        title: "日常体系迭代",
        startDate: "2026-06-01",
        dueDate: null,
        isLongTerm: true,
      })
      .returning();

    const goalDetail = await getGoalWithDetails(ltGoal.id, db);
    expect(goalDetail?.isLongTerm).toBe(true);
    expect(goalDetail?.targetDate).toBeNull();

    const projectDetail = await getProjectDetail(ltProject.id, db);
    expect(projectDetail?.isLongTerm).toBe(true);
    expect(projectDetail?.dueDate).toBeNull();
  });
});
