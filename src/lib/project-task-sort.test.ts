import { describe, expect, it } from "vitest";
import {
  computeManualReorderUpdates,
  sortProjectTasks,
  type ProjectSortableTask,
} from "./project-task-sort";

function makeTask(
  id: string,
  overrides: Partial<ProjectSortableTask> = {},
): ProjectSortableTask {
  return {
    id,
    title: `任务 ${id}`,
    status: "todo",
    priority: "p2",
    startDate: null,
    dueDate: null,
    sortOrder: 0,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("project-task-sort helpers", () => {
  it("keeps open tasks ahead of closed tasks and sorts by priority, dueDate, and title", () => {
    const tasks = [
      makeTask("done-p1", { status: "done", priority: "p1", dueDate: "2026-12-05", title: "已完成A" }),
      makeTask("open-p3", { priority: "p3", dueDate: "2026-12-10", title: "Beta" }),
      makeTask("open-p1", { priority: "p1", dueDate: null, title: "Alpha" }),
      makeTask("open-p2", { priority: "p2", dueDate: "2026-12-02", title: "Gamma" }),
    ];

    expect(sortProjectTasks(tasks, "priority", "asc").map((t) => t.id)).toEqual([
      "open-p1",
      "open-p2",
      "open-p3",
      "done-p1",
    ]);

    expect(sortProjectTasks(tasks, "priority", "desc").map((t) => t.id)).toEqual([
      "open-p3",
      "open-p2",
      "open-p1",
      "done-p1",
    ]);

    // Missing dueDate always stays at end of open group in both asc & desc
    expect(sortProjectTasks(tasks, "dueDate", "asc").map((t) => t.id)).toEqual([
      "open-p2",
      "open-p3",
      "open-p1",
      "done-p1",
    ]);
    expect(sortProjectTasks(tasks, "dueDate", "desc").map((t) => t.id)).toEqual([
      "open-p3",
      "open-p2",
      "open-p1",
      "done-p1",
    ]);

    expect(sortProjectTasks(tasks, "title", "asc").map((t) => t.id)).toEqual([
      "open-p1",
      "open-p3",
      "open-p2",
      "done-p1",
    ]);
  });

  it("computes minimal spaced sortOrder updates within the same completion group", () => {
    const tasks = [
      makeTask("a", { sortOrder: 10 }),
      makeTask("b", { sortOrder: 20 }),
      makeTask("c", { sortOrder: 30 }),
      makeTask("d", { status: "done", sortOrder: 10 }),
    ];

    // Cross-group drag is ignored
    expect(computeManualReorderUpdates(tasks, "a", "d")).toEqual([]);
    expect(computeManualReorderUpdates(tasks, "a", "a")).toEqual([]);

    // Moving 'c' before 'a' reassigns 10, 20, 30 -> c=10, a=20, b=30
    expect(computeManualReorderUpdates(tasks, "c", "a")).toEqual([
      { id: "c", sortOrder: 10 },
      { id: "a", sortOrder: 20 },
      { id: "b", sortOrder: 30 },
    ]);

    // Moving 'a' after 'b' leaves 'c' at 30 unchanged
    expect(computeManualReorderUpdates(tasks, "a", "b")).toEqual([
      { id: "b", sortOrder: 10 },
      { id: "a", sortOrder: 20 },
    ]);
  });
});
