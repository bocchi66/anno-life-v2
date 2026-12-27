import type { Metadata } from "next";
import { listGoalsWithDetails, listProjectsWithStats } from "@/lib/goals";
import { listTasksWithSubtasks } from "@/lib/tasks";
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

  const [rows, projects, goals] = await Promise.all([
    listTasksWithSubtasks({}),
    listProjectsWithStats(),
    listGoalsWithDetails(),
  ]);
  const serialized = rows.map(serializeTask);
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
      projectOptions={projectOptions}
      goalOptions={goalOptions}
    />
  );
}
