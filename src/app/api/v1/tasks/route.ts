import { getDb, schema } from "@/db";
import type { TaskPriority, TaskStatus } from "@/db/schema";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { authenticateV1Request } from "@/lib/api-tokens";
import { invalidateTaskCountsCache } from "@/lib/perf-cache";
import { getTaskWithSubtasks, listTasksWithSubtasks } from "@/lib/tasks";
import { isUuid, taskCreateSchema, taskPrioritySchema, taskStatusSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const auth = await authenticateV1Request(request, "read");
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from") || undefined;
    const to = url.searchParams.get("to") || undefined;
    const statuses = url.searchParams
      .getAll("status")
      .flatMap((s) => s.split(","))
      .map((s) => taskStatusSchema.safeParse(s))
      .filter((r) => r.success)
      .map((r) => r.data) as TaskStatus[];
    const priorityParam = url.searchParams.get("priority");
    const priority = taskPrioritySchema.safeParse(priorityParam).success
      ? (priorityParam as TaskPriority)
      : undefined;
    const tag = url.searchParams.get("tag") || undefined;
    const q = url.searchParams.get("q") || undefined;
    const unscheduledOnly = url.searchParams.get("unscheduled") === "1";
    const projectIdParam = url.searchParams.get("projectId");
    const goalIdParam = url.searchParams.get("goalId");
    const projectId = projectIdParam && isUuid(projectIdParam) ? projectIdParam : undefined;
    const goalId = goalIdParam && isUuid(goalIdParam) ? goalIdParam : undefined;

    const rows = await listTasksWithSubtasks({
      from,
      to,
      statuses,
      priority,
      tag,
      q,
      unscheduledOnly,
      projectId,
      goalId,
    });

    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  const auth = await authenticateV1Request(request, "tasks:write");
  if (!auth.ok) return auth.response;

  try {
    const raw = await readJson<unknown>(request);
    const data = taskCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.tasks)
      .values({
        title: data.title,
        description: data.description ?? null,
        status: data.status,
        priority: data.priority,
        tags: data.tags,
        isAllDay: data.isAllDay,
        startDate: data.startDate ?? null,
        dueDate: data.dueDate ?? data.startDate ?? null,
        startAt: data.startAt ? new Date(data.startAt) : null,
        endAt: data.endAt ? new Date(data.endAt) : null,
        completedAt: data.status === "done" ? new Date() : null,
        recurrenceRule: data.recurrenceRule ?? null,
        sortOrder: data.sortOrder,
        projectId: data.projectId ?? null,
        goalId: data.goalId ?? null,
        linkedItemId: data.linkedItemId ?? null,
      })
      .returning();

    if (created && data.subtasks?.length) {
      await db.insert(schema.taskSubtasks).values(
        data.subtasks.map((sub, idx) => ({
          taskId: created.id,
          title: sub.title,
          completed: sub.completed,
          sortOrder: idx,
        })),
      );
    }

    const bundle = await getTaskWithSubtasks(created.id, db);
    invalidateTaskCountsCache(db);
    return ok(bundle, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
