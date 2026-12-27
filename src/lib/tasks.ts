import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Task, TaskPriority, TaskRecurrenceRule, TaskStatus, TaskSubtask } from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";
import { invalidateTaskCountsCache } from "@/lib/perf-cache";

export interface TaskWithSubtasks extends Task {
  subtasks: TaskSubtask[];
}

export interface TaskFilterOptions {
  from?: string;
  to?: string;
  statuses?: TaskStatus[];
  priority?: TaskPriority;
  tag?: string;
  q?: string;
  unscheduledOnly?: boolean;
  projectId?: string;
  goalId?: string;
}

function parseYmd(ymd: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function formatUtcYmd(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const pFrom = parseYmd(toDateOnly(fromYmd));
  const pTo = parseYmd(toDateOnly(toYmd));
  if (!pFrom || !pTo) return 0;
  const ms = Date.UTC(pTo[0], pTo[1] - 1, pTo[2]) - Date.UTC(pFrom[0], pFrom[1] - 1, pFrom[2]);
  return Math.round(ms / 86_400_000);
}

export function addDaysYmdUtc(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(toDateOnly(ymd));
  if (!parsed) return ymd;
  const dt = new Date(Date.UTC(parsed[0], parsed[1] - 1, parsed[2] + deltaDays));
  return formatUtcYmd(dt);
}

/**
 * Compute the next YYYY-MM-DD occurrence date for a recurring task using UTC calendar math.
 * Returns null if `rule.until` would be exceeded.
 */
export function computeNextRecurrenceDate(
  currentDate: string | null,
  rule: TaskRecurrenceRule,
  fallbackToday = todayISO(),
): string | null {
  const anchorStr = toDateOnly(currentDate) || toDateOnly(fallbackToday) || todayISO();
  const parsed = parseYmd(anchorStr);
  if (!parsed) return null;

  const [year, month, day] = parsed;
  const interval = Math.max(1, Math.floor(rule.interval || 1));
  let nextDateStr: string;

  if (rule.freq === "daily") {
    const dt = new Date(Date.UTC(year, month - 1, day + interval));
    nextDateStr = formatUtcYmd(dt);
  } else if (rule.freq === "weekly") {
    const weekdays = [...new Set((rule.byWeekday ?? []).filter((d) => d >= 0 && d <= 6))];
    if (weekdays.length === 0) {
      const dt = new Date(Date.UTC(year, month - 1, day + interval * 7));
      nextDateStr = formatUtcYmd(dt);
    } else {
      // Order within Monday-first week (Mon=0 .. Sun=6)
      const toMonIdx = (jsDay: number) => (jsDay + 6) % 7;
      const anchorUtc = new Date(Date.UTC(year, month - 1, day));
      const anchorMonIdx = toMonIdx(anchorUtc.getUTCDay());
      const sortedMon = weekdays
        .map((d) => ({ jsDay: d, monIdx: toMonIdx(d) }))
        .sort((a, b) => a.monIdx - b.monIdx);

      const laterThisWeek = sortedMon.find((w) => w.monIdx > anchorMonIdx);
      if (laterThisWeek) {
        const dt = new Date(Date.UTC(year, month - 1, day + (laterThisWeek.monIdx - anchorMonIdx)));
        nextDateStr = formatUtcYmd(dt);
      } else {
        const mondayOfAnchorWeek = day - anchorMonIdx;
        const firstNextWeek = sortedMon[0]!;
        const dt = new Date(
          Date.UTC(year, month - 1, mondayOfAnchorWeek + interval * 7 + firstNextWeek.monIdx),
        );
        nextDateStr = formatUtcYmd(dt);
      }
    }
  } else {
    // monthly: clamp day to month end (e.g. Jan 31 + 1 month -> Feb 28/29)
    const rawMonthZero = month - 1 + interval;
    const targetYear = year + Math.floor(rawMonthZero / 12);
    const targetMonthZero = ((rawMonthZero % 12) + 12) % 12;
    const maxDays = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();
    const targetDay = Math.min(day, maxDays);
    nextDateStr = formatUtcYmd(new Date(Date.UTC(targetYear, targetMonthZero, targetDay)));
  }

  const untilStr = rule.until ? toDateOnly(rule.until) : "";
  if (untilStr && nextDateStr > untilStr) return null;
  return nextDateStr;
}

/**
 * Shift a timestamp by the calendar day difference between `fromDate` and `toDate`
 * while keeping the time-of-day unchanged.
 */
export function shiftTimestampByDayDelta(
  ts: Date | string | null,
  fromDate: string | null,
  toDate: string,
): Date | null {
  if (!ts) return null;
  const fromNorm = toDateOnly(fromDate);
  const toNorm = toDateOnly(toDate);
  const d = typeof ts === "string" ? new Date(ts) : ts;
  if (Number.isNaN(d.getTime())) return null;
  if (!fromNorm || !toNorm) return d;

  const pFrom = parseYmd(fromNorm);
  const pTo = parseYmd(toNorm);
  if (!pFrom || !pTo) return d;

  const deltaMs =
    Date.UTC(pTo[0], pTo[1] - 1, pTo[2]) - Date.UTC(pFrom[0], pFrom[1] - 1, pFrom[2]);
  return new Date(d.getTime() + deltaMs);
}

function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, "\\$&");
}

export async function attachSubtasks(taskRows: Task[], db: DB): Promise<TaskWithSubtasks[]> {
  if (taskRows.length === 0) return [];
  const taskIds = taskRows.map((t) => t.id);
  const subtaskRows = await db
    .select()
    .from(schema.taskSubtasks)
    .where(inArray(schema.taskSubtasks.taskId, taskIds))
    .orderBy(asc(schema.taskSubtasks.sortOrder), asc(schema.taskSubtasks.createdAt));

  const map = new Map<string, TaskSubtask[]>();
  for (const row of subtaskRows) {
    const list = map.get(row.taskId) ?? [];
    list.push(row);
    map.set(row.taskId, list);
  }
  return taskRows.map((task) => ({ ...task, subtasks: map.get(task.id) ?? [] }));
}

export async function listTasksWithSubtasks(
  filters: TaskFilterOptions = {},
  dbOverride?: DB,
): Promise<TaskWithSubtasks[]> {
  const db = dbOverride ?? (await getDb());
  const conditions = [];

  if (filters.unscheduledOnly) {
    conditions.push(and(isNull(schema.tasks.dueDate), isNull(schema.tasks.startDate)));
  } else {
    if (filters.from) {
      conditions.push(sql`coalesce(${schema.tasks.dueDate}, ${schema.tasks.startDate}) >= ${filters.from}`);
    }
    if (filters.to) {
      conditions.push(sql`coalesce(${schema.tasks.startDate}, ${schema.tasks.dueDate}) <= ${filters.to}`);
    }
  }
  if (filters.statuses?.length) {
    conditions.push(inArray(schema.tasks.status, filters.statuses));
  }
  if (filters.priority) {
    conditions.push(eq(schema.tasks.priority, filters.priority));
  }
  if (filters.tag) {
    conditions.push(sql`${filters.tag} = ANY(${schema.tasks.tags})`);
  }
  if (filters.projectId) {
    conditions.push(eq(schema.tasks.projectId, filters.projectId));
  }
  if (filters.goalId) {
    conditions.push(eq(schema.tasks.goalId, filters.goalId));
  }
  if (filters.q?.trim()) {
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(or(ilike(schema.tasks.title, pattern), ilike(schema.tasks.description, pattern)));
  }

  const rows = await db
    .select()
    .from(schema.tasks)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(
      asc(schema.tasks.sortOrder),
      asc(schema.tasks.dueDate),
      asc(schema.tasks.priority),
      desc(schema.tasks.createdAt),
    );

  return attachSubtasks(rows, db);
}

/**
 * Load all open tasks plus historical done/cancelled tasks inside `[from, to]`,
 * and report whether older historical tasks exist outside the window.
 */
export async function listTasksForWorkspaceWindow(
  from: string,
  to: string,
  dbOverride?: DB,
): Promise<{ rows: TaskWithSubtasks[]; hasMoreHistory: boolean }> {
  const db = dbOverride ?? (await getDb());
  const inWindowOrOpen = or(
    inArray(schema.tasks.status, ["todo", "in_progress"]),
    and(
      sql`coalesce(${schema.tasks.dueDate}, ${schema.tasks.startDate}) >= ${from}`,
      sql`coalesce(${schema.tasks.startDate}, ${schema.tasks.dueDate}) <= ${to}`,
    ),
  );
  const outsideHistory = and(
    inArray(schema.tasks.status, ["done", "cancelled"]),
    or(
      sql`coalesce(${schema.tasks.dueDate}, ${schema.tasks.startDate}) < ${from}`,
      sql`coalesce(${schema.tasks.startDate}, ${schema.tasks.dueDate}) > ${to}`,
      and(isNull(schema.tasks.dueDate), isNull(schema.tasks.startDate)),
    ),
  );

  const [rows, olderProbe] = await Promise.all([
    db
      .select()
      .from(schema.tasks)
      .where(inWindowOrOpen)
      .orderBy(
        asc(schema.tasks.sortOrder),
        asc(schema.tasks.dueDate),
        asc(schema.tasks.priority),
        desc(schema.tasks.createdAt),
      ),
    db.select({ id: schema.tasks.id }).from(schema.tasks).where(outsideHistory).limit(1),
  ]);

  return {
    rows: await attachSubtasks(rows, db),
    hasMoreHistory: olderProbe.length > 0,
  };
}

export async function getTaskWithSubtasks(
  id: string,
  dbOverride?: DB,
): Promise<TaskWithSubtasks | null> {
  const db = dbOverride ?? (await getDb());
  const [task] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, id)).limit(1);
  if (!task) return null;
  const [withSubtasks] = await attachSubtasks([task], db);
  return withSubtasks ?? null;
}

export interface TaskPatchInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  isAllDay?: boolean;
  startDate?: string | null;
  dueDate?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  recurrenceRule?: TaskRecurrenceRule | null;
  sortOrder?: number;
  projectId?: string | null;
  goalId?: string | null;
  linkedItemId?: string | null;
}

export async function updateTaskAndHandleRecurrence(
  id: string,
  patch: TaskPatchInput,
  dbOverride?: DB,
): Promise<{ task: TaskWithSubtasks; nextTask: TaskWithSubtasks | null } | null> {
  const db = dbOverride ?? (await getDb());

  const result = await db.transaction(async (tx) => {
    const existing = await getTaskWithSubtasks(id, tx as unknown as DB);
    if (!existing) return null;

    const nextStatus = patch.status ?? existing.status;
    const transitioningToDone = existing.status !== "done" && nextStatus === "done";
    const reopeningFromDone = existing.status === "done" && patch.status && patch.status !== "done";

    const existingStart = toDateOnly(existing.startDate) || null;
    const existingDue = toDateOnly(existing.dueDate) || null;
    let finalStart =
      patch.startDate !== undefined ? toDateOnly(patch.startDate) || null : existingStart;
    let finalDue = patch.dueDate !== undefined ? toDateOnly(patch.dueDate) || null : existingDue;

    if (finalStart && !finalDue) {
      finalDue = finalStart;
    }
    if (finalStart && finalDue && finalStart > finalDue) {
      if (patch.startDate !== undefined && patch.dueDate === undefined) {
        finalDue = finalStart;
      } else if (patch.dueDate !== undefined && patch.startDate === undefined) {
        finalStart = finalDue;
      } else {
        finalDue = finalStart;
      }
    }

    const updateValues: Partial<typeof schema.tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (patch.title !== undefined) updateValues.title = patch.title;
    if (patch.description !== undefined) updateValues.description = patch.description;
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.priority !== undefined) updateValues.priority = patch.priority;
    if (patch.tags !== undefined) updateValues.tags = patch.tags;
    if (patch.isAllDay !== undefined) updateValues.isAllDay = patch.isAllDay;
    if (patch.startDate !== undefined || finalStart !== existingStart) {
      updateValues.startDate = finalStart;
    }
    if (patch.dueDate !== undefined || finalDue !== existingDue) {
      updateValues.dueDate = finalDue;
    }
    if (patch.startAt !== undefined) {
      updateValues.startAt = patch.startAt ? new Date(patch.startAt) : null;
    }
    if (patch.endAt !== undefined) {
      updateValues.endAt = patch.endAt ? new Date(patch.endAt) : null;
    }
    if (patch.recurrenceRule !== undefined) updateValues.recurrenceRule = patch.recurrenceRule;
    if (patch.sortOrder !== undefined) updateValues.sortOrder = patch.sortOrder;
    if (patch.projectId !== undefined) updateValues.projectId = patch.projectId;
    if (patch.goalId !== undefined) updateValues.goalId = patch.goalId;
    if (patch.linkedItemId !== undefined) updateValues.linkedItemId = patch.linkedItemId;

    if (transitioningToDone) {
      updateValues.completedAt = new Date();
    } else if (reopeningFromDone) {
      updateValues.completedAt = null;
    }

    const whereCond = transitioningToDone
      ? and(eq(schema.tasks.id, id), ne(schema.tasks.status, "done"))
      : eq(schema.tasks.id, id);

    const [updated] = await tx
      .update(schema.tasks)
      .set(updateValues)
      .where(whereCond)
      .returning();

    if (!updated) {
      const latest = await getTaskWithSubtasks(id, tx as unknown as DB);
      return latest ? { task: latest, nextTask: null } : null;
    }

    let nextTask: TaskWithSubtasks | null = null;
    const activeRule = updated.recurrenceRule;

    if (transitioningToDone && activeRule) {
      const updatedStart = toDateOnly(updated.startDate) || null;
      const updatedDue = toDateOnly(updated.dueDate) || null;
      const anchorDate = updatedDue || updatedStart;
      const nextDue = computeNextRecurrenceDate(anchorDate, activeRule);
      if (nextDue) {
        const chainParentId = updated.recurrenceParentId ?? updated.id;
        const [alreadySpawned] = await tx
          .select({ id: schema.tasks.id })
          .from(schema.tasks)
          .where(
            and(
              eq(schema.tasks.recurrenceParentId, chainParentId),
              eq(schema.tasks.dueDate, nextDue),
            ),
          )
          .limit(1);

        if (!alreadySpawned) {
          const nextStartDate =
            updatedStart && anchorDate
              ? addDaysYmdUtc(updatedStart, diffDaysYmd(anchorDate, nextDue))
              : null;
          const nextStart = shiftTimestampByDayDelta(updated.startAt, anchorDate, nextDue);
          const nextEnd = shiftTimestampByDayDelta(updated.endAt, anchorDate, nextDue);

          const [createdNext] = await tx
            .insert(schema.tasks)
            .values({
              title: updated.title,
              description: updated.description,
              status: "todo",
              priority: updated.priority,
              tags: updated.tags,
              isAllDay: updated.isAllDay,
              startDate: nextStartDate,
              dueDate: nextDue,
              startAt: nextStart,
              endAt: nextEnd,
              recurrenceRule: activeRule,
              recurrenceParentId: chainParentId,
              sortOrder: updated.sortOrder,
              projectId: updated.projectId,
              goalId: updated.goalId,
              linkedItemId: updated.linkedItemId,
            })
            .returning();

          let clonedSubtasks: TaskSubtask[] = [];
          if (createdNext && existing.subtasks.length > 0) {
            clonedSubtasks = await tx
              .insert(schema.taskSubtasks)
              .values(
                existing.subtasks.map((s) => ({
                  taskId: createdNext.id,
                  title: s.title,
                  completed: false,
                  sortOrder: s.sortOrder,
                })),
              )
              .returning();
          }
          if (createdNext) {
            nextTask = { ...createdNext, subtasks: clonedSubtasks };
          }
        }
      }
    }

    return {
      task: { ...updated, subtasks: existing.subtasks },
      nextTask,
    };
  });
  if (result) invalidateTaskCountsCache(db);
  return result;
}
