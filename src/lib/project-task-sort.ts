import type { TaskPriority, TaskStatus } from "@/db/schema";

export type ProjectTaskSortBy =
  | "manual"
  | "priority"
  | "dueDate"
  | "updatedAt"
  | "createdAt"
  | "title";

export type SortDirection = "asc" | "desc";

export interface ProjectSortableTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null;
  dueDate: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  p1: 1,
  p2: 2,
  p3: 3,
  p4: 4,
};

export function isTaskClosed(status: TaskStatus): boolean {
  return status === "done" || status === "cancelled";
}

function compareByManual<T extends ProjectSortableTask>(a: T, b: T): number {
  const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (orderDiff !== 0) return orderDiff;
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

/**
 * Sort project tasks while keeping open tasks ahead of completed/cancelled tasks.
 */
export function sortProjectTasks<T extends ProjectSortableTask>(
  tasks: readonly T[],
  sortBy: ProjectTaskSortBy,
  direction: SortDirection = "asc",
): T[] {
  const sign = direction === "desc" ? -1 : 1;

  return [...tasks].sort((a, b) => {
    const closedDiff = Number(isTaskClosed(a.status)) - Number(isTaskClosed(b.status));
    if (closedDiff !== 0) return closedDiff;

    if (sortBy === "manual") {
      return compareByManual(a, b);
    }

    if (sortBy === "priority") {
      const diff = (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * sign;
      if (diff !== 0) return diff;
      return compareByManual(a, b);
    }

    if (sortBy === "dueDate") {
      const aDate = a.dueDate ?? a.startDate ?? null;
      const bDate = b.dueDate ?? b.startDate ?? null;
      if (aDate && !bDate) return -1;
      if (!aDate && bDate) return 1;
      if (aDate && bDate && aDate !== bDate) {
        return aDate.localeCompare(bDate) * sign;
      }
      return compareByManual(a, b);
    }

    if (sortBy === "updatedAt") {
      const diff =
        (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * sign;
      if (diff !== 0) return diff;
      return compareByManual(a, b);
    }

    if (sortBy === "createdAt") {
      const diff =
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * sign;
      if (diff !== 0) return diff;
      return compareByManual(a, b);
    }

    const titleDiff = a.title.localeCompare(b.title, "zh-CN") * sign;
    if (titleDiff !== 0) return titleDiff;
    return compareByManual(a, b);
  });
}

/**
 * Reorder a task within its completion status group and return spaced `sortOrder`
 * updates (`10, 20, 30...`) only for items whose `sortOrder` changed.
 */
export function computeManualReorderUpdates<T extends ProjectSortableTask>(
  tasks: readonly T[],
  draggedId: string,
  targetId: string,
): Array<{ id: string; sortOrder: number }> {
  if (!draggedId || !targetId || draggedId === targetId) return [];

  const manualSorted = sortProjectTasks(tasks, "manual", "asc");
  const dragged = manualSorted.find((t) => t.id === draggedId);
  const target = manualSorted.find((t) => t.id === targetId);
  if (!dragged || !target) return [];

  const closedGroup = isTaskClosed(dragged.status);
  if (isTaskClosed(target.status) !== closedGroup) {
    return [];
  }

  const groupItems = manualSorted.filter((t) => isTaskClosed(t.status) === closedGroup);
  const fromIdx = groupItems.findIndex((t) => t.id === draggedId);
  const toIdx = groupItems.findIndex((t) => t.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return [];

  const reordered = [...groupItems];
  const [moved] = reordered.splice(fromIdx, 1);
  if (!moved) return [];
  reordered.splice(toIdx, 0, moved);

  const updates: Array<{ id: string; sortOrder: number }> = [];
  for (let i = 0; i < reordered.length; i += 1) {
    const item = reordered[i]!;
    const nextOrder = (i + 1) * 10;
    if (item.sortOrder !== nextOrder) {
      updates.push({ id: item.id, sortOrder: nextOrder });
    }
  }
  return updates;
}
