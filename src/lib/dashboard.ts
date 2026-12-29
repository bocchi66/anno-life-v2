import { asc, count, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { serializeHabit, type HabitItem } from "@/features/habits/types";
import { serializeMemo, type MemoItem } from "@/features/memos/types";
import { serializeTask, type TaskItem } from "@/features/tasks/types";
import { listHabitsWithProgress } from "@/lib/habits";
import { inProgressEntries, type LibraryEntry } from "@/lib/library";
import { getMemoStats, listMemosWithRelations } from "@/lib/memos";
import type { SectionKey } from "@/lib/media";
import { overviewStats, type OverviewStats } from "@/lib/stats";
import { getOrLoadPageSnapshot } from "@/lib/perf-cache";
import { attachSubtasks } from "@/lib/tasks";
import { toDateOnly, todayISO } from "@/lib/utils";

const PRIORITY_RANK: Record<string, number> = { p1: 1, p2: 2, p3: 3, p4: 4 };

function taskBucket(startDate: string | null, dueDate: string | null, todayYmd: string): number {
  const start = startDate || dueDate;
  const end = dueDate || startDate;
  if (!start || !end) return 3;
  if (end < todayYmd) return 0; // overdue
  if (start <= todayYmd && end >= todayYmd) return 1; // today / active range
  return 2; // upcoming
}

export interface DashboardSnapshot {
  todayYmd: string;
  year: number;
  openTaskCount: number;
  todayTaskCount: number;
  tasks: TaskItem[];
  memoCount: number;
  memoWeekCount: number;
  docCount: number;
  memos: MemoItem[];
  availableTags: string[];
  habits: HabitItem[];
  overview: OverviewStats;
  continuing: Record<SectionKey, LibraryEntry[]>;
}

export async function getDashboardSnapshot(dbArg?: DB): Promise<DashboardSnapshot> {
  const db = dbArg ?? (await getDb());
  const now = new Date();
  const todayYmd = todayISO();
  const year = now.getFullYear();

  const load = async (): Promise<DashboardSnapshot> => {
    const [
      allOpenTasks,
      memoPage,
      memoStats,
      [{ value: docCount }],
      activeHabits,
      overview,
      continuing,
    ] = await Promise.all([
      db
        .select()
        .from(schema.tasks)
        .where(inArray(schema.tasks.status, ["todo", "in_progress"]))
        .orderBy(
          asc(schema.tasks.sortOrder),
          asc(schema.tasks.dueDate),
          asc(schema.tasks.priority),
          desc(schema.tasks.createdAt),
        ),
      listMemosWithRelations({ archived: false, pageSize: 4 }, db),
      getMemoStats(db),
      db
        .select({ value: count() })
        .from(schema.documents)
        .where(eq(schema.documents.archived, false)),
      listHabitsWithProgress({ includeArchived: false, todayYmd }, db),
      overviewStats(year),
      inProgressEntries(3),
    ]);

    const sortedTasks = [...allOpenTasks].sort((a, b) => {
      const sa = a.startDate ? toDateOnly(a.startDate) : null;
      const da = a.dueDate ? toDateOnly(a.dueDate) : null;
      const sb = b.startDate ? toDateOnly(b.startDate) : null;
      const dbDate = b.dueDate ? toDateOnly(b.dueDate) : null;
      const bucketDiff = taskBucket(sa, da, todayYmd) - taskBucket(sb, dbDate, todayYmd);
      if (bucketDiff !== 0) return bucketDiff;
      const endA = da || sa;
      const endB = dbDate || sb;
      if (endA && endB && endA !== endB) return endA.localeCompare(endB);
      const priDiff = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      if (priDiff !== 0) return priDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const todayTaskCount = allOpenTasks.filter((t) => {
      const s = t.startDate ? toDateOnly(t.startDate) : null;
      const d = t.dueDate ? toDateOnly(t.dueDate) : null;
      const start = s || d;
      return Boolean(start && start <= todayYmd);
    }).length;

    const memoWeekCount = memoStats.heatmap
      .slice(-7)
      .reduce((sum, cell) => sum + cell.count, 0);

    const topTasks = await attachSubtasks(sortedTasks.slice(0, 8), db);

    return {
      todayYmd,
      year,
      openTaskCount: allOpenTasks.length,
      todayTaskCount,
      tasks: topTasks.map(serializeTask),
      memoCount: memoStats.total,
      memoWeekCount,
      docCount: Number(docCount ?? 0),
      memos: memoPage.rows.map(serializeMemo),
      availableTags: memoStats.tagCounts.map((t) => t.tag),
      habits: activeHabits.map(serializeHabit),
      overview,
      continuing,
    };
  };

  if (!dbArg) {
    return getOrLoadPageSnapshot(db, `dashboard:${todayYmd}:${year}`, 30_000, load, true);
  }
  return load();
}
