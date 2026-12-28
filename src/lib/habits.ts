import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { FocusArea, Habit, HabitLog } from "@/db/schema";
import { clamp, toDateOnly, todayISO } from "@/lib/utils";

export type HabitFrequencyType = "daily" | "weekly" | "monthly";

export interface HabitDayCell {
  date: string;
  count: number;
  done: boolean;
  note: string | null;
}

export interface HabitWithProgress extends Habit {
  area: FocusArea | null;
  todayCount: number;
  todayNote: string | null;
  todayDone: boolean;
  weekCount: number;
  weekDone: boolean;
  monthCount: number;
  monthDone: boolean;
  currentStreak: number;
  longestStreak: number;
  completionRate30d: number;
  totalCheckIns: number;
  recentLogs: HabitDayCell[];
}

export interface HabitOverviewStats {
  activeHabits: number;
  todayDoneCount: number;
  totalCheckIns: number;
  bestStreak: number;
  avgRate30d: number;
  heatmap: Array<{
    date: string;
    count: number;
    completedHabits: number;
    totalHabits: number;
  }>;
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

export function addDaysYmdUtc(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(toDateOnly(ymd));
  if (!parsed) return ymd;
  const dt = new Date(Date.UTC(parsed[0], parsed[1] - 1, parsed[2] + deltaDays));
  return formatUtcYmd(dt);
}

export function startOfWeekMondayUtc(ymd: string): string {
  const parsed = parseYmd(toDateOnly(ymd));
  if (!parsed) return ymd;
  const dt = new Date(Date.UTC(parsed[0], parsed[1] - 1, parsed[2]));
  const monOffset = (dt.getUTCDay() + 6) % 7;
  return addDaysYmdUtc(toDateOnly(ymd), -monOffset);
}

export function computeDailyHabitStreaks(
  completedDates: string[],
  todayYmd = todayISO(),
): { currentStreak: number; longestStreak: number } {
  const unique = [...new Set(completedDates.map((d) => toDateOnly(d)).filter(Boolean))].sort();
  if (unique.length === 0) return { currentStreak: 0, longestStreak: 0 };

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    if (addDaysYmdUtc(unique[i - 1]!, 1) === unique[i]) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const dateSet = new Set(unique);
  const yesterdayYmd = addDaysYmdUtc(todayYmd, -1);
  let cursor = dateSet.has(todayYmd) ? todayYmd : dateSet.has(yesterdayYmd) ? yesterdayYmd : null;
  let currentStreak = 0;

  while (cursor && dateSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysYmdUtc(cursor, -1);
  }

  return { currentStreak, longestStreak };
}

export function computeWeeklyHabitStreaks(
  dateCounts: Map<string, number>,
  targetPerPeriod: number,
  todayYmd = todayISO(),
): { currentStreak: number; longestStreak: number } {
  const target = Math.max(1, targetPerPeriod);
  const weekTotals = new Map<string, number>();

  for (const [date, count] of dateCounts.entries()) {
    if (count <= 0) continue;
    const weekStart = startOfWeekMondayUtc(date);
    weekTotals.set(weekStart, (weekTotals.get(weekStart) ?? 0) + count);
  }

  const metWeeks = [...weekTotals.entries()]
    .filter(([, total]) => total >= target)
    .map(([weekStart]) => weekStart)
    .sort();

  if (metWeeks.length === 0) return { currentStreak: 0, longestStreak: 0 };

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < metWeeks.length; i += 1) {
    if (addDaysYmdUtc(metWeeks[i - 1]!, 7) === metWeeks[i]) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const metSet = new Set(metWeeks);
  const thisWeek = startOfWeekMondayUtc(todayYmd);
  const lastWeek = addDaysYmdUtc(thisWeek, -7);
  let cursor = metSet.has(thisWeek) ? thisWeek : metSet.has(lastWeek) ? lastWeek : null;
  let currentStreak = 0;

  while (cursor && metSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysYmdUtc(cursor, -7);
  }

  return { currentStreak, longestStreak };
}

function addMonthsYmUtc(ym: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function computeMonthlyHabitStreaks(
  dateCounts: Map<string, number>,
  targetPerPeriod: number,
  todayYmd = todayISO(),
): { currentStreak: number; longestStreak: number } {
  const target = Math.max(1, targetPerPeriod);
  const monthTotals = new Map<string, number>();

  for (const [date, count] of dateCounts.entries()) {
    if (count <= 0) continue;
    const ym = toDateOnly(date).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    monthTotals.set(ym, (monthTotals.get(ym) ?? 0) + count);
  }

  const metMonths = [...monthTotals.entries()]
    .filter(([, total]) => total >= target)
    .map(([ym]) => ym)
    .sort();

  if (metMonths.length === 0) return { currentStreak: 0, longestStreak: 0 };

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < metMonths.length; i += 1) {
    if (addMonthsYmUtc(metMonths[i - 1]!, 1) === metMonths[i]) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const metSet = new Set(metMonths);
  const thisMonth = toDateOnly(todayYmd).slice(0, 7);
  const lastMonth = addMonthsYmUtc(thisMonth, -1);
  let cursor = metSet.has(thisMonth) ? thisMonth : metSet.has(lastMonth) ? lastMonth : null;
  let currentStreak = 0;

  while (cursor && metSet.has(cursor)) {
    currentStreak += 1;
    cursor = addMonthsYmUtc(cursor, -1);
  }

  return { currentStreak, longestStreak };
}

async function hydrateHabits(
  habitRows: Habit[],
  todayYmd: string,
  db: DB,
): Promise<HabitWithProgress[]> {
  if (habitRows.length === 0) return [];

  const habitIds = habitRows.map((h) => h.id);
  const areaIds = [
    ...new Set(habitRows.map((h) => h.areaId).filter((id): id is string => Boolean(id))),
  ];

  interface CompactHabitLog {
    habitId: string;
    logDate: string;
    count: number;
    note: string | null;
  }

  const recentDates = Array.from({ length: 84 }, (_, idx) =>
    addDaysYmdUtc(todayYmd, idx - 83),
  );
  const recentStart = recentDates[0] ?? todayYmd;

  const [areaRows, logRows] = await Promise.all([
    areaIds.length
      ? db.select().from(schema.focusAreas).where(inArray(schema.focusAreas.id, areaIds))
      : Promise.resolve([]),
    db
      .select({
        habitId: schema.habitLogs.habitId,
        logDate: sql<string>`${schema.habitLogs.logDate}::text`,
        count: schema.habitLogs.count,
        note: sql<string | null>`CASE WHEN ${schema.habitLogs.logDate} >= ${recentStart} THEN ${schema.habitLogs.note} ELSE NULL END`,
      })
      .from(schema.habitLogs)
      .where(inArray(schema.habitLogs.habitId, habitIds))
      .orderBy(asc(schema.habitLogs.logDate)),
  ]);

  const areaMap = new Map(areaRows.map((a) => [a.id, a]));
  const logsByHabit = new Map<string, CompactHabitLog[]>();
  for (const log of logRows) {
    const list = logsByHabit.get(log.habitId) ?? [];
    list.push(log);
    logsByHabit.set(log.habitId, list);
  }

  const weekStart = startOfWeekMondayUtc(todayYmd);
  const weekEnd = addDaysYmdUtc(weekStart, 6);
  const currentMonth = toDateOnly(todayYmd).slice(0, 7);
  const date30Start = addDaysYmdUtc(todayYmd, -29);
  const date28Start = addDaysYmdUtc(todayYmd, -27);

  return habitRows.map((habit) => {
    const logs = logsByHabit.get(habit.id) ?? [];
    const target = Math.max(1, habit.targetPerPeriod || 1);
    const logByDate = new Map<string, CompactHabitLog>();
    const dateCounts = new Map<string, number>();

    let weekCount = 0;
    let monthCount = 0;
    let totalCheckIns = 0;
    let sum28 = 0;

    for (const log of logs) {
      const ymd =
        typeof log.logDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(log.logDate)
          ? log.logDate
          : toDateOnly(log.logDate);
      if (!ymd) continue;
      logByDate.set(ymd, log);
      dateCounts.set(ymd, log.count);
      totalCheckIns += log.count;
      if (ymd >= weekStart && ymd <= weekEnd) {
        weekCount += log.count;
      }
      if (ymd.slice(0, 7) === currentMonth) {
        monthCount += log.count;
      }
      if (ymd >= date28Start && ymd <= todayYmd) {
        sum28 += log.count;
      }
    }

    const todayLog = logByDate.get(todayYmd);
    const todayCount = todayLog?.count ?? 0;
    const todayNote = todayLog?.note ?? null;
    const todayDone =
      habit.frequencyType === "daily" ? todayCount >= target : todayCount > 0;
    const monthDone =
      habit.frequencyType === "monthly" ? monthCount >= target : todayDone;
    const weekDone =
      habit.frequencyType === "weekly"
        ? weekCount >= target
        : habit.frequencyType === "monthly"
          ? monthDone
          : todayDone;

    let streaks: { currentStreak: number; longestStreak: number };
    let completionRate30d: number;

    if (habit.frequencyType === "monthly") {
      streaks = computeMonthlyHabitStreaks(dateCounts, target, todayYmd);
      completionRate30d = Math.round(clamp(monthCount / target, 0, 1) * 100);
    } else if (habit.frequencyType === "weekly") {
      streaks = computeWeeklyHabitStreaks(dateCounts, target, todayYmd);
      completionRate30d = Math.round(clamp(sum28 / (4 * target), 0, 1) * 100);
    } else {
      const completedDates = [...dateCounts.entries()]
        .filter(([, count]) => count >= target)
        .map(([date]) => date);
      streaks = computeDailyHabitStreaks(completedDates, todayYmd);

      let done30 = 0;
      for (const [date, count] of dateCounts.entries()) {
        if (date >= date30Start && date <= todayYmd && count >= target) {
          done30 += 1;
        }
      }
      completionRate30d = Math.round((done30 / 30) * 100);
    }

    const recentLogs: HabitDayCell[] = recentDates.map((date) => {
      const log = logByDate.get(date);
      const count = log?.count ?? 0;
      const done = habit.frequencyType === "daily" ? count >= target : count > 0;
      return {
        date,
        count,
        done,
        note: log?.note ?? null,
      };
    });

    return {
      ...habit,
      area: habit.areaId ? areaMap.get(habit.areaId) ?? null : null,
      todayCount,
      todayNote,
      todayDone,
      weekCount,
      weekDone,
      monthCount,
      monthDone,
      currentStreak: streaks.currentStreak,
      longestStreak: streaks.longestStreak,
      completionRate30d,
      totalCheckIns,
      recentLogs,
    };
  });
}

export async function listHabitsWithProgress(
  options: { includeArchived?: boolean; todayYmd?: string } = {},
  dbArg?: DB,
): Promise<HabitWithProgress[]> {
  const db = dbArg ?? (await getDb());
  const todayYmd = options.todayYmd ?? todayISO();

  const rows = await db
    .select()
    .from(schema.habits)
    .where(options.includeArchived ? undefined : eq(schema.habits.archived, false))
    .orderBy(asc(schema.habits.archived), asc(schema.habits.sortOrder), desc(schema.habits.createdAt));

  return hydrateHabits(rows, todayYmd, db);
}

export async function getHabitWithProgress(
  habitId: string,
  todayYmd = todayISO(),
  dbArg?: DB,
): Promise<HabitWithProgress | null> {
  const db = dbArg ?? (await getDb());
  const [habit] = await db
    .select()
    .from(schema.habits)
    .where(eq(schema.habits.id, habitId))
    .limit(1);
  if (!habit) return null;
  const [hydrated] = await hydrateHabits([habit], todayYmd, db);
  return hydrated ?? null;
}

export async function upsertHabitCheckIn(
  habitId: string,
  input: {
    logDate?: string;
    count?: number;
    note?: string | null;
    mode?: "set" | "increment";
  },
  dbArg?: DB,
): Promise<{ log: HabitLog; habit: HabitWithProgress } | null> {
  const db = dbArg ?? (await getDb());
  const [habitRow] = await db
    .select()
    .from(schema.habits)
    .where(eq(schema.habits.id, habitId))
    .limit(1);
  if (!habitRow) return null;

  const todayYmd = todayISO();
  const logDate = input.logDate ? toDateOnly(input.logDate) : todayYmd;
  const deltaOrCount = Math.max(1, Math.round(input.count ?? 1));

  const [savedLog] = await db
    .insert(schema.habitLogs)
    .values({
      habitId,
      logDate,
      count: deltaOrCount,
      note: input.note ?? null,
    })
    .onConflictDoUpdate({
      target: [schema.habitLogs.habitId, schema.habitLogs.logDate],
      set: {
        count:
          input.mode === "increment"
            ? sql`${schema.habitLogs.count} + ${deltaOrCount}`
            : deltaOrCount,
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    })
    .returning();

  const hydrated = await getHabitWithProgress(habitId, todayYmd, db);
  if (!hydrated) return null;
  return { log: savedLog!, habit: hydrated };
}

export async function deleteHabitCheckIn(
  habitId: string,
  logDate?: string,
  dbArg?: DB,
): Promise<{ deleted: boolean; habit: HabitWithProgress } | null> {
  const db = dbArg ?? (await getDb());
  const [habitRow] = await db
    .select({ id: schema.habits.id })
    .from(schema.habits)
    .where(eq(schema.habits.id, habitId))
    .limit(1);
  if (!habitRow) return null;

  const todayYmd = todayISO();
  const targetDate = logDate ? toDateOnly(logDate) : todayYmd;

  const deletedRows = await db
    .delete(schema.habitLogs)
    .where(and(eq(schema.habitLogs.habitId, habitId), eq(schema.habitLogs.logDate, targetDate)))
    .returning({ id: schema.habitLogs.id });

  const hydrated = await getHabitWithProgress(habitId, todayYmd, db);
  if (!hydrated) return null;
  return { deleted: deletedRows.length > 0, habit: hydrated };
}

export function computeHabitOverviewStats(
  active: HabitWithProgress[],
  todayYmd = todayISO(),
): HabitOverviewStats {
  const recentDates = Array.from({ length: 84 }, (_, idx) =>
    addDaysYmdUtc(todayYmd, idx - 83),
  );

  const countByDate = new Map<string, number>();
  const completedByDate = new Map<string, number>();

  for (const habit of active) {
    for (const cell of habit.recentLogs) {
      if (cell.count > 0) {
        countByDate.set(cell.date, (countByDate.get(cell.date) ?? 0) + cell.count);
      }
      if (cell.done) {
        completedByDate.set(cell.date, (completedByDate.get(cell.date) ?? 0) + 1);
      }
    }
  }

  const heatmap = recentDates.map((date) => ({
    date,
    count: countByDate.get(date) ?? 0,
    completedHabits: completedByDate.get(date) ?? 0,
    totalHabits: active.length,
  }));

  const todayDoneCount = active.filter((h) => h.todayDone).length;
  const totalCheckIns = active.reduce((sum, h) => sum + h.totalCheckIns, 0);
  const bestStreak = active.reduce((max, h) => Math.max(max, h.longestStreak), 0);
  const avgRate30d =
    active.length > 0
      ? Math.round(active.reduce((sum, h) => sum + h.completionRate30d, 0) / active.length)
      : 0;

  return {
    activeHabits: active.length,
    todayDoneCount,
    totalCheckIns,
    bestStreak,
    avgRate30d,
    heatmap,
  };
}

export async function getHabitOverviewStats(
  todayYmd = todayISO(),
  dbArg?: DB,
): Promise<HabitOverviewStats> {
  const db = dbArg ?? (await getDb());
  const active = await listHabitsWithProgress({ includeArchived: false, todayYmd }, db);
  return computeHabitOverviewStats(active, todayYmd);
}
