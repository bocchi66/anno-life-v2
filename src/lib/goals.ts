import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type {
  FocusArea,
  Goal,
  GoalStatus,
  KeyResult,
  Project,
  ProjectStatus,
} from "@/db/schema";
import { listTasksWithSubtasks, type TaskWithSubtasks } from "@/lib/tasks";
import { clamp } from "@/lib/utils";

export interface KrProgressInput {
  startValue: number | string;
  currentValue: number | string;
  targetValue: number | string;
  weight?: number | null;
}

export interface GoalWithDetails extends Goal {
  area: FocusArea | null;
  keyResults: KeyResult[];
  projectCount: number;
  taskTotal: number;
  taskDone: number;
}

export interface ProjectWithStats extends Project {
  area: FocusArea | null;
  goal: { id: string; title: string; status: GoalStatus } | null;
  taskStats: {
    total: number;
    done: number;
    open: number;
    progress: number;
  };
}

export interface ProjectDetailBundle extends ProjectWithStats {
  tasks: TaskWithSubtasks[];
}

/**
 * Computes weighted 0..100 progress across key results, supporting both
 * increasing (start < target) and decreasing (start > target) metrics.
 */
export function computeWeightedGoalProgress(krs: KrProgressInput[]): number {
  if (krs.length === 0) return 0;

  let totalWeight = 0;
  let weightedSum = 0;

  for (const kr of krs) {
    const start = Number(kr.startValue) || 0;
    const current = Number(kr.currentValue) || 0;
    const target = Number(kr.targetValue) || 0;
    const weight = Math.max(1, Math.round(Number(kr.weight) || 1));

    let ratio: number;
    if (target === start) {
      ratio = current >= target ? 1 : 0;
    } else {
      ratio = clamp((current - start) / (target - start), 0, 1);
    }

    weightedSum += ratio * 100 * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return 0;
  return Math.round(weightedSum / totalWeight);
}

export async function recalculateGoalProgress(
  goalId: string,
  dbArg?: DB,
): Promise<Goal | null> {
  const db = dbArg ?? (await getDb());
  const [goal] = await db
    .select()
    .from(schema.goals)
    .where(eq(schema.goals.id, goalId))
    .limit(1);
  if (!goal) return null;

  const krs = await db
    .select()
    .from(schema.keyResults)
    .where(eq(schema.keyResults.goalId, goalId));

  if (krs.length === 0) return goal;

  const nextProgress = computeWeightedGoalProgress(krs);
  const [updated] = await db
    .update(schema.goals)
    .set({ progress: nextProgress, updatedAt: new Date() })
    .where(eq(schema.goals.id, goalId))
    .returning();

  return updated ?? goal;
}

export async function listFocusAreas(
  includeArchived = false,
  dbArg?: DB,
): Promise<FocusArea[]> {
  const db = dbArg ?? (await getDb());
  return db
    .select()
    .from(schema.focusAreas)
    .where(includeArchived ? undefined : eq(schema.focusAreas.archived, false))
    .orderBy(asc(schema.focusAreas.sortOrder), asc(schema.focusAreas.createdAt));
}

async function hydrateGoals(goalRows: Goal[], db: DB): Promise<GoalWithDetails[]> {
  if (goalRows.length === 0) return [];

  const goalIds = goalRows.map((g) => g.id);
  const areaIds = [...new Set(goalRows.map((g) => g.areaId).filter((id): id is string => Boolean(id)))];

  const [areaRows, krRows, projectCountRows, taskAggRows] = await Promise.all([
    areaIds.length
      ? db.select().from(schema.focusAreas).where(inArray(schema.focusAreas.id, areaIds))
      : Promise.resolve([]),
    db
      .select()
      .from(schema.keyResults)
      .where(inArray(schema.keyResults.goalId, goalIds))
      .orderBy(asc(schema.keyResults.sortOrder), asc(schema.keyResults.createdAt)),
    db
      .select({
        goalId: schema.projects.goalId,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.projects)
      .where(inArray(schema.projects.goalId, goalIds))
      .groupBy(schema.projects.goalId),
    db
      .select({
        goalId: schema.tasks.goalId,
        total: sql<number>`count(*)::int`,
        done: sql<number>`count(*) FILTER (WHERE ${schema.tasks.status} = 'done')::int`,
      })
      .from(schema.tasks)
      .where(and(inArray(schema.tasks.goalId, goalIds), ne(schema.tasks.status, "cancelled")))
      .groupBy(schema.tasks.goalId),
  ]);

  const areaMap = new Map(areaRows.map((a) => [a.id, a]));
  const krMap = new Map<string, KeyResult[]>();
  for (const kr of krRows) {
    const list = krMap.get(kr.goalId) ?? [];
    list.push(kr);
    krMap.set(kr.goalId, list);
  }

  const projCountMap = new Map<string, number>();
  for (const p of projectCountRows) {
    if (p.goalId) projCountMap.set(p.goalId, Number(p.c ?? 0));
  }

  const taskStatsMap = new Map<string, { total: number; done: number }>();
  for (const t of taskAggRows) {
    if (t.goalId) {
      taskStatsMap.set(t.goalId, { total: Number(t.total ?? 0), done: Number(t.done ?? 0) });
    }
  }

  return goalRows.map((goal) => {
    const tStats = taskStatsMap.get(goal.id) ?? { total: 0, done: 0 };
    return {
      ...goal,
      area: goal.areaId ? areaMap.get(goal.areaId) ?? null : null,
      keyResults: krMap.get(goal.id) ?? [],
      projectCount: projCountMap.get(goal.id) ?? 0,
      taskTotal: tStats.total,
      taskDone: tStats.done,
    };
  });
}

export async function listGoalsWithDetails(
  filters: { areaId?: string; status?: GoalStatus; timeframe?: string } = {},
  dbArg?: DB,
): Promise<GoalWithDetails[]> {
  const db = dbArg ?? (await getDb());
  const conditions = [];
  if (filters.areaId) conditions.push(eq(schema.goals.areaId, filters.areaId));
  if (filters.status) conditions.push(eq(schema.goals.status, filters.status));
  if (filters.timeframe) conditions.push(eq(schema.goals.timeframe, filters.timeframe));

  const rows = await db
    .select()
    .from(schema.goals)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(schema.goals.status), desc(schema.goals.updatedAt), desc(schema.goals.createdAt));

  return hydrateGoals(rows, db);
}

export async function getGoalWithDetails(
  id: string,
  dbArg?: DB,
): Promise<GoalWithDetails | null> {
  const db = dbArg ?? (await getDb());
  const [goal] = await db
    .select()
    .from(schema.goals)
    .where(eq(schema.goals.id, id))
    .limit(1);
  if (!goal) return null;
  const [hydrated] = await hydrateGoals([goal], db);
  return hydrated ?? null;
}

async function hydrateProjects(projectRows: Project[], db: DB): Promise<ProjectWithStats[]> {
  if (projectRows.length === 0) return [];

  const projectIds = projectRows.map((p) => p.id);
  const areaIds = [...new Set(projectRows.map((p) => p.areaId).filter((id): id is string => Boolean(id)))];
  const goalIds = [...new Set(projectRows.map((p) => p.goalId).filter((id): id is string => Boolean(id)))];

  const [areaRows, goalRows, taskAggRows] = await Promise.all([
    areaIds.length
      ? db.select().from(schema.focusAreas).where(inArray(schema.focusAreas.id, areaIds))
      : Promise.resolve([]),
    goalIds.length
      ? db
          .select({ id: schema.goals.id, title: schema.goals.title, status: schema.goals.status })
          .from(schema.goals)
          .where(inArray(schema.goals.id, goalIds))
      : Promise.resolve([]),
    db
      .select({
        projectId: schema.tasks.projectId,
        total: sql<number>`count(*)::int`,
        done: sql<number>`count(*) FILTER (WHERE ${schema.tasks.status} = 'done')::int`,
        open: sql<number>`count(*) FILTER (WHERE ${schema.tasks.status} <> 'done')::int`,
      })
      .from(schema.tasks)
      .where(and(inArray(schema.tasks.projectId, projectIds), ne(schema.tasks.status, "cancelled")))
      .groupBy(schema.tasks.projectId),
  ]);

  const areaMap = new Map(areaRows.map((a) => [a.id, a]));
  const goalMap = new Map(goalRows.map((g) => [g.id, g]));
  const statsMap = new Map<string, { total: number; done: number; open: number }>();

  for (const t of taskAggRows) {
    if (!t.projectId) continue;
    statsMap.set(t.projectId, {
      total: Number(t.total ?? 0),
      done: Number(t.done ?? 0),
      open: Number(t.open ?? 0),
    });
  }

  return projectRows.map((project) => {
    const rawStats = statsMap.get(project.id) ?? { total: 0, done: 0, open: 0 };
    const progress =
      rawStats.total > 0
        ? Math.round((rawStats.done / rawStats.total) * 100)
        : project.status === "completed"
          ? 100
          : 0;
    return {
      ...project,
      area: project.areaId ? areaMap.get(project.areaId) ?? null : null,
      goal: project.goalId ? goalMap.get(project.goalId) ?? null : null,
      taskStats: { ...rawStats, progress },
    };
  });
}

export async function listProjectsWithStats(
  filters: { areaId?: string; goalId?: string; status?: ProjectStatus } = {},
  dbArg?: DB,
): Promise<ProjectWithStats[]> {
  const db = dbArg ?? (await getDb());
  const conditions = [];
  if (filters.areaId) conditions.push(eq(schema.projects.areaId, filters.areaId));
  if (filters.goalId) conditions.push(eq(schema.projects.goalId, filters.goalId));
  if (filters.status) conditions.push(eq(schema.projects.status, filters.status));

  const rows = await db
    .select()
    .from(schema.projects)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(schema.projects.sortOrder), desc(schema.projects.updatedAt), desc(schema.projects.createdAt));

  return hydrateProjects(rows, db);
}

export async function getProjectDetail(
  id: string,
  dbArg?: DB,
): Promise<ProjectDetailBundle | null> {
  const db = dbArg ?? (await getDb());
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, id))
    .limit(1);
  if (!project) return null;

  const [[hydrated], tasks] = await Promise.all([
    hydrateProjects([project], db),
    listTasksWithSubtasks({ projectId: id }, db),
  ]);

  if (!hydrated) return null;
  return { ...hydrated, tasks };
}

export async function listActiveProjectOptions(
  dbArg?: DB,
): Promise<Array<{ id: string; title: string; goalId: string | null }>> {
  const db = dbArg ?? (await getDb());
  return db
    .select({
      id: schema.projects.id,
      title: schema.projects.title,
      goalId: schema.projects.goalId,
    })
    .from(schema.projects)
    .where(ne(schema.projects.status, "archived"))
    .orderBy(desc(schema.projects.updatedAt));
}

export async function listActiveGoalOptions(
  dbArg?: DB,
): Promise<Array<{ id: string; title: string }>> {
  const db = dbArg ?? (await getDb());
  return db
    .select({
      id: schema.goals.id,
      title: schema.goals.title,
    })
    .from(schema.goals)
    .where(ne(schema.goals.status, "archived"))
    .orderBy(desc(schema.goals.updatedAt));
}
