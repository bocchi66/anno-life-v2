import type { Metadata } from "next";
import { listGoalsWithDetails, listProjectsWithStats } from "@/lib/goals";
import { getTaskCategories } from "@/lib/settings";
import { addDaysYmdUtc, listTasksForWorkspaceWindow } from "@/lib/tasks";
import { todayISO } from "@/lib/utils";
import { TaskWorkspace } from "@/features/tasks/task-workspace";
import { serializeTask, type TaskViewMode } from "@/features/tasks/types";

export const metadata: Metadata = { title: "日历待办" };
export const dynamic = "force-dynamic";

const ALLOWED_VIEWS: TaskViewMode[] = ["calendar", "list", "quadrant", "board"];

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const params = await searchParams;
  const initialView: TaskViewMode = ALLOWED_VIEWS.includes(params.view as TaskViewMode)
    ? (params.view as TaskViewMode)
    : "calendar";

  const today = todayISO();
  const windowFrom = addDaysYmdUtc(today, -45);
  const windowTo = addDaysYmdUtc(today, 45);

  const [taskBundle, projects, goals, categories] = await Promise.all([
    listTasksForWorkspaceWindow(windowFrom, windowTo),
    listProjectsWithStats(),
    listGoalsWithDetails(),
    getTaskCategories(),
  ]);
  const serialized = taskBundle.rows.map(serializeTask);
  const projectOptions = projects
    .filter((p) => p.status !== "archived")
    .map((p) => ({ id: p.id, title: p.title, goalId: p.goalId }));
  const goalOptions = goals
    .filter((g) => g.status !== "archived")
    .map((g) => ({ id: g.id, title: g.title }));

  return (
    <TaskWorkspace
      initialTasks={serialized}
      initialView={initialView}
      initialHasMoreHistory={taskBundle.hasMoreHistory}
      initialCategories={categories}
      projectOptions={projectOptions}
      goalOptions={goalOptions}
    />
  );
}
