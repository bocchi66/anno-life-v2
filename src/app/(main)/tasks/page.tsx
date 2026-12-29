import type { Metadata } from "next";
import { listActiveGoalOptions, listActiveProjectOptions } from "@/lib/goals";
import { getTaskCalendarPrefs, getTaskCategories } from "@/lib/settings";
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

  const [taskBundle, projectOptions, goalOptions, categories, calendarPrefs] = await Promise.all([
    listTasksForWorkspaceWindow(windowFrom, windowTo),
    listActiveProjectOptions(),
    listActiveGoalOptions(),
    getTaskCategories(),
    getTaskCalendarPrefs(),
  ]);
  const serialized = taskBundle.rows.map(serializeTask);

  return (
    <TaskWorkspace
      initialTasks={serialized}
      initialView={initialView}
      initialHasMoreHistory={taskBundle.hasMoreHistory}
      initialCategories={categories}
      initialCalendarPrefs={calendarPrefs}
      projectOptions={projectOptions}
      goalOptions={goalOptions}
    />
  );
}
