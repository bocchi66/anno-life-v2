import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  addDaysYmdUtc,
  computeNextRecurrenceDate,
  diffDaysYmd,
  listTasksWithSubtasks,
  shiftTimestampByDayDelta,
  updateTaskAndHandleRecurrence,
} from "./tasks";
import {
  formatTaskDateSpan,
  getTaskDateSpan,
  packWeekTaskLanes,
  type TaskItem,
} from "@/features/tasks/types";

describe("computeNextRecurrenceDate", () => {
  it("advances daily recurrence by interval", () => {
    expect(computeNextRecurrenceDate("2026-12-26", { freq: "daily", interval: 1 })).toBe("2026-12-27");
    expect(computeNextRecurrenceDate("2026-12-30", { freq: "daily", interval: 3 })).toBe("2027-01-02");
  });

  it("advances weekly recurrence with and without byWeekday", () => {
    expect(computeNextRecurrenceDate("2026-12-26", { freq: "weekly", interval: 1 })).toBe("2027-01-02");
    // 2026-12-21 is Monday (jsDay=1). Next selected weekday: Wed (3), Fri (5).
    expect(
      computeNextRecurrenceDate("2026-12-21", { freq: "weekly", interval: 1, byWeekday: [1, 3, 5] }),
    ).toBe("2026-12-23");
    // From Friday (5) with interval 2 -> Monday 2 weeks later (2027-01-04)
    expect(
      computeNextRecurrenceDate("2026-12-25", { freq: "weekly", interval: 2, byWeekday: [1, 3, 5] }),
    ).toBe("2027-01-04");
  });

  it("clamps monthly recurrence at month end and honors until cutoff", () => {
    expect(computeNextRecurrenceDate("2026-01-31", { freq: "monthly", interval: 1 })).toBe("2026-02-28");
    expect(computeNextRecurrenceDate("2024-01-31", { freq: "monthly", interval: 1 })).toBe("2024-02-29");
    expect(
      computeNextRecurrenceDate("2026-12-26", { freq: "daily", interval: 2, until: "2026-12-27" }),
    ).toBeNull();
  });
});

describe("shiftTimestampByDayDelta", () => {
  it("shifts timestamps while preserving time of day", () => {
    const shifted = shiftTimestampByDayDelta("2026-12-26T09:30:00.000Z", "2026-12-26", "2026-12-29");
    expect(shifted?.toISOString()).toBe("2026-12-29T09:30:00.000Z");
  });
});

describe("tasks database integration", () => {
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

  it("lists tasks with subtasks and spawns next occurrence on recurring completion", async () => {
    const [task] = await db
      .insert(schema.tasks)
      .values({
        title: "每周复盘",
        priority: "p1",
        status: "todo",
        isAllDay: false,
        dueDate: "2026-12-26",
        startAt: new Date("2026-12-26T10:00:00.000Z"),
        endAt: new Date("2026-12-26T11:00:00.000Z"),
        recurrenceRule: { freq: "weekly", interval: 1 },
      })
      .returning();

    await db.insert(schema.taskSubtasks).values([
      { taskId: task.id, title: "整理待办", completed: true, sortOrder: 0 },
      { taskId: task.id, title: "写下周计划", completed: true, sortOrder: 1 },
    ]);

    const result = await updateTaskAndHandleRecurrence(task.id, { status: "done" }, db);
    expect(result).not.toBeNull();
    expect(result?.task.status).toBe("done");
    expect(result?.task.completedAt).not.toBeNull();
    expect(result?.nextTask).not.toBeNull();
    expect(result?.nextTask?.dueDate).toBe("2027-01-02");
    expect(result?.nextTask?.status).toBe("todo");
    expect(result?.nextTask?.startAt?.toISOString()).toBe("2027-01-02T10:00:00.000Z");
    expect(result?.nextTask?.subtasks).toHaveLength(2);
    expect(result?.nextTask?.subtasks.every((s) => !s.completed)).toBe(true);

    const openList = await listTasksWithSubtasks({ statuses: ["todo"] }, db);
    expect(openList.some((t) => t.id === result?.nextTask?.id)).toBe(true);

    const doneList = await listTasksWithSubtasks({ statuses: ["done"] }, db);
    expect(doneList.some((t) => t.id === task.id)).toBe(true);
  });

  it("supports startDate/dueDate spans, range overlap queries, edge updates, and recurring span preservation", async () => {
    const [multi] = await db
      .insert(schema.tasks)
      .values({
        title: "年终总结冲刺",
        priority: "p1",
        status: "todo",
        isAllDay: true,
        startDate: "2026-12-24",
        dueDate: "2026-12-28",
        recurrenceRule: { freq: "weekly", interval: 1 },
      })
      .returning();

    // Overlap query matching middle of the range
    const midOverlap = await listTasksWithSubtasks(
      { from: "2026-12-26", to: "2026-12-26" },
      db,
    );
    expect(midOverlap.some((t) => t.id === multi.id)).toBe(true);

    // Out-of-range query excludes it
    const futureOnly = await listTasksWithSubtasks(
      { from: "2026-12-29", to: "2026-12-31" },
      db,
    );
    expect(futureOnly.some((t) => t.id === multi.id)).toBe(false);

    // Simulate dragging right edge past startDate backward -> auto-clamps startDate
    const resizedEnd = await updateTaskAndHandleRecurrence(
      multi.id,
      { dueDate: "2026-12-22" },
      db,
    );
    expect(resizedEnd?.task.startDate).toBe("2026-12-22");
    expect(resizedEnd?.task.dueDate).toBe("2026-12-22");

    // Expand right edge to create a 3-day span (2026-12-22 .. 2026-12-24)
    const expanded = await updateTaskAndHandleRecurrence(
      multi.id,
      { dueDate: "2026-12-24" },
      db,
    );
    expect(expanded?.task.startDate).toBe("2026-12-22");
    expect(expanded?.task.dueDate).toBe("2026-12-24");

    // Completing recurring 3-day task preserves 3-day span in next occurrence
    const completed = await updateTaskAndHandleRecurrence(multi.id, { status: "done" }, db);
    expect(completed?.nextTask?.startDate).toBe("2026-12-29");
    expect(completed?.nextTask?.dueDate).toBe("2026-12-31");
  });

  it("does not spawn duplicate next occurrences when a recurring task cycles done -> todo -> done", async () => {
    const [daily] = await db
      .insert(schema.tasks)
      .values({
        title: "每日站会不重复裂变",
        status: "todo",
        priority: "p2",
        dueDate: "2026-12-26",
        recurrenceRule: { freq: "daily", interval: 1 },
      })
      .returning();

    const firstDone = await updateTaskAndHandleRecurrence(daily.id, { status: "done" }, db);
    expect(firstDone?.nextTask?.dueDate).toBe("2026-12-27");

    await updateTaskAndHandleRecurrence(daily.id, { status: "todo" }, db);
    const secondDone = await updateTaskAndHandleRecurrence(daily.id, { status: "done" }, db);
    expect(secondDone?.nextTask).toBeNull();

    const rows = await listTasksWithSubtasks({ q: "每日站会不重复裂变" }, db);
    expect(rows).toHaveLength(2); // original + 1 spawned occurrence
  });
});

describe("calendar date span and lane packing", () => {
  const baseTask = (overrides: Partial<TaskItem>): TaskItem => ({
    id: "t-1",
    title: "示例",
    description: null,
    status: "todo",
    priority: "p2",
    tags: [],
    isAllDay: true,
    startDate: null,
    dueDate: null,
    startAt: null,
    endAt: null,
    completedAt: null,
    recurrenceRule: null,
    recurrenceParentId: null,
    sortOrder: 0,
    projectId: null,
    goalId: null,
    linkedItemId: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    subtasks: [],
    ...overrides,
  });

  it("computes spans, day diffs, and week lane packing without overlap", () => {
    expect(diffDaysYmd("2026-12-21", "2026-12-24")).toBe(3);
    expect(addDaysYmdUtc("2026-12-21", 3)).toBe("2026-12-24");

    const single = baseTask({ id: "single", dueDate: "2026-12-23" });
    expect(getTaskDateSpan(single)).toEqual({ start: "2026-12-23", end: "2026-12-23" });
    expect(formatTaskDateSpan(single, true)).toBe("12-23");

    const spanTask = baseTask({
      id: "span",
      startDate: "2026-12-20", // previous week
      dueDate: "2026-12-24",
    });
    expect(formatTaskDateSpan(spanTask, true)).toBe("12-20 → 12-24");

    const weekDays = [
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ];
    const laterTask = baseTask({
      id: "later",
      startDate: "2026-12-25",
      dueDate: "2026-12-27",
    });
    const placed = packWeekTaskLanes([single, spanTask, laterTask], weekDays);

    const pSpan = placed.find((p) => p.task.id === "span")!;
    const pSingle = placed.find((p) => p.task.id === "single")!;
    const pLater = placed.find((p) => p.task.id === "later")!;

    expect(pSpan.colStart).toBe(0);
    expect(pSpan.colSpan).toBe(4);
    expect(pSpan.startsInWeek).toBe(false);
    expect(pSpan.endsInWeek).toBe(true);
    expect(pSpan.lane).toBe(0);

    // Overlaps with pSpan -> pushed to lane 1
    expect(pSingle.colStart).toBe(2);
    expect(pSingle.colSpan).toBe(1);
    expect(pSingle.lane).toBe(1);

    // Does not overlap with pSpan (25..27 vs 21..24) -> reuses lane 0
    expect(pLater.colStart).toBe(4);
    expect(pLater.colSpan).toBe(3);
    expect(pLater.lane).toBe(0);
  });
});
