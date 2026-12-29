import { and, count, desc, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { TaskPriority } from "@/db/schema";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { getOrLoadPageSnapshot } from "@/lib/perf-cache";
import { APP_TZ, tzYearBounds, workbenchActivityHeatmap } from "@/lib/workbench-timeline";

export interface WorkbenchYearStats {
  year: number;
  tasks: {
    completed: number;
    created: number;
    openNow: number;
    byPriority: Record<TaskPriority, number>;
    monthlyCompleted: number[];
  };
  habits: {
    checkIns: number;
    activeHabits: number;
    activeDays: number;
    topHabits: Array<{
      id: string;
      title: string;
      color: string;
      count: number;
      unit: string | null;
    }>;
    monthlyCheckIns: number[];
  };
  focus: {
    sessions: number;
    totalMin: number;
    coinsEarned: number;
    avgSessionMin: number;
    monthlyMin: number[];
  };
  notes: {
    memos: number;
    docsUpdated: number;
    topTags: Array<{ tag: string; count: number }>;
    monthlyNotes: number[];
  };
  finance: {
    incomeCents: number;
    expenseCents: number;
    netCents: number;
    txCount: number;
    topExpenseCategories: Array<{ category: string; amountCents: number }>;
    monthly: Array<{
      month: number;
      label: string;
      incomeCents: number;
      expenseCents: number;
    }>;
  };
  health: {
    workouts: number;
    workoutMin: number;
    calories: number;
    metricDays: number;
    avgWeightKg: number | null;
    avgSleepHours: number | null;
    monthlyWorkoutMin: number[];
  };
  growth: {
    goalsCompleted: number;
    activeGoals: number;
    activeGoalsAvgProgress: number;
    projectsCompleted: number;
    reviewsCount: number;
    reviewsAvgRating: number | null;
  };
  assets: {
    purchasedCount: number;
    purchasedCents: number;
    inUseCount: number;
    inUseCents: number;
  };
  archive: {
    totals: Record<SectionKey, number>;
    completedThisYear: Record<SectionKey, number>;
    totalCompletedThisYear: number;
    totalTimeMin: number;
    loggedTimeMin: number;
    logCount: number;
    averageRating: number | null;
    monthlyCompleted: number[];
  };
  heatmap: Array<{ date: string; count: number; minutes: number }>;
  activeDays: number;
  longestStreak: number;
  totalEvents: number;
  busiestMonth: { month: number; label: string; events: number } | null;
  monthlyOutput: Array<{
    month: number;
    label: string;
    tasks: number;
    notes: number;
    archive: number;
    focusHours: number;
    workoutHours: number;
  }>;
  moduleDistribution: Array<{ name: string; value: number; color: string }>;
}

const SECTION_KEYS: SectionKey[] = ["games", "movies", "anime", "books"];

const TYPE_TO_SECTION = new Map<string, SectionKey>(
  SECTION_KEYS.flatMap((section) => SECTIONS[section].types.map((t) => [t, section] as const)),
);

function zero12(): number[] {
  return Array.from({ length: 12 }, () => 0);
}

function monthIndexFromNum(month1Based: unknown): number {
  const m = Number(month1Based);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m - 1 : -1;
}

function computeLongestDayStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  let best = 1;
  let cur = 1;
  let prevMs = Date.UTC(
    Number(dates[0]!.slice(0, 4)),
    Number(dates[0]!.slice(5, 7)) - 1,
    Number(dates[0]!.slice(8, 10)),
  );
  for (let i = 1; i < dates.length; i += 1) {
    const d = dates[i]!;
    const ms = Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
    if (ms - prevMs === 86_400_000) {
      cur += 1;
      if (cur > best) best = cur;
    } else if (ms > prevMs) {
      cur = 1;
    }
    prevMs = ms;
  }
  return best;
}

export async function getWorkbenchYearStats(
  year: number,
  dbArg?: DB,
): Promise<WorkbenchYearStats> {
  const db = dbArg ?? (await getDb());
  const load = async (): Promise<WorkbenchYearStats> => {
  const { startDate, endDate, startUtc, endUtc } = tzYearBounds(year);

  const [
    taskCompletedRows,
    taskPriorityRows,
    taskCreatedCount,
    taskOpenCount,
    habitMonthlyRows,
    habitTopRows,
    habitActiveCount,
    habitActiveDaysCount,
    focusMonthlyRows,
    memoMonthlyRows,
    docMonthlyRows,
    tagResult,
    financeMonthlyRows,
    financeExpenseCatRows,
    workoutMonthlyRows,
    metricSummaryRow,
    goalSummaryRow,
    projectCompletedCount,
    reviewSummaryRow,
    assetPurchasedRow,
    assetInUseRow,
    archiveTypeRows,
    archiveMonthlyRows,
    archiveLogSummaryRow,
    heatmap,
  ] = await Promise.all([
    // Tasks completed monthly in year
    db
      .select({
        month: sql<number>`extract(month from (${schema.tasks.completedAt} AT TIME ZONE ${APP_TZ}))::int`,
        count: count(),
      })
      .from(schema.tasks)
      .where(
        and(
          eq(schema.tasks.status, "done"),
          isNotNull(schema.tasks.completedAt),
          gte(schema.tasks.completedAt, startUtc),
          lt(schema.tasks.completedAt, endUtc),
        ),
      )
      .groupBy(sql`1`),

    // Completed task priority breakdown
    db
      .select({
        priority: schema.tasks.priority,
        count: count(),
      })
      .from(schema.tasks)
      .where(
        and(
          eq(schema.tasks.status, "done"),
          isNotNull(schema.tasks.completedAt),
          gte(schema.tasks.completedAt, startUtc),
          lt(schema.tasks.completedAt, endUtc),
        ),
      )
      .groupBy(schema.tasks.priority),

    // Tasks created in year
    db
      .select({ value: count() })
      .from(schema.tasks)
      .where(and(gte(schema.tasks.createdAt, startUtc), lt(schema.tasks.createdAt, endUtc)))
      .then((r) => Number(r[0]?.value ?? 0)),

    // Tasks currently open
    db
      .select({ value: count() })
      .from(schema.tasks)
      .where(inArray(schema.tasks.status, ["todo", "in_progress"]))
      .then((r) => Number(r[0]?.value ?? 0)),

    // Habits monthly check-ins
    db
      .select({
        month: sql<number>`extract(month from ${schema.habitLogs.logDate})::int`,
        count: sql<number>`coalesce(sum(${schema.habitLogs.count}), 0)::int`,
      })
      .from(schema.habitLogs)
      .where(and(gte(schema.habitLogs.logDate, startDate), lte(schema.habitLogs.logDate, endDate)))
      .groupBy(sql`1`),

    // Top 6 habits by check-in count in year
    db
      .select({
        id: schema.habits.id,
        title: schema.habits.title,
        color: schema.habits.color,
        unit: schema.habits.unit,
        count: sql<number>`coalesce(sum(${schema.habitLogs.count}), 0)::int`,
      })
      .from(schema.habitLogs)
      .innerJoin(schema.habits, eq(schema.habits.id, schema.habitLogs.habitId))
      .where(and(gte(schema.habitLogs.logDate, startDate), lte(schema.habitLogs.logDate, endDate)))
      .groupBy(schema.habits.id, schema.habits.title, schema.habits.color, schema.habits.unit)
      .orderBy(desc(sql`coalesce(sum(${schema.habitLogs.count}), 0)`))
      .limit(6),

    // Active habits count
    db
      .select({ value: count() })
      .from(schema.habits)
      .where(eq(schema.habits.archived, false))
      .then((r) => Number(r[0]?.value ?? 0)),

    // Distinct habit check-in days in year
    db
      .select({ value: sql<number>`count(distinct ${schema.habitLogs.logDate})::int` })
      .from(schema.habitLogs)
      .where(and(gte(schema.habitLogs.logDate, startDate), lte(schema.habitLogs.logDate, endDate)))
      .then((r) => Number(r[0]?.value ?? 0)),

    // Focus sessions monthly
    db
      .select({
        month: sql<number>`extract(month from (${schema.focusSessions.endedAt} AT TIME ZONE ${APP_TZ}))::int`,
        sessions: count(),
        minutes: sql<number>`coalesce(sum(${schema.focusSessions.durationMin}), 0)::int`,
        coins: sql<number>`coalesce(sum(${schema.focusSessions.coinsEarned}), 0)::int`,
      })
      .from(schema.focusSessions)
      .where(
        and(
          eq(schema.focusSessions.status, "completed"),
          gte(schema.focusSessions.endedAt, startUtc),
          lt(schema.focusSessions.endedAt, endUtc),
        ),
      )
      .groupBy(sql`1`),

    // Memos monthly
    db
      .select({
        month: sql<number>`extract(month from (${schema.memos.createdAt} AT TIME ZONE ${APP_TZ}))::int`,
        count: count(),
      })
      .from(schema.memos)
      .where(
        and(
          eq(schema.memos.archived, false),
          gte(schema.memos.createdAt, startUtc),
          lt(schema.memos.createdAt, endUtc),
        ),
      )
      .groupBy(sql`1`),

    // Documents updated monthly
    db
      .select({
        month: sql<number>`extract(month from (${schema.documents.updatedAt} AT TIME ZONE ${APP_TZ}))::int`,
        count: count(),
      })
      .from(schema.documents)
      .where(
        and(
          eq(schema.documents.archived, false),
          gte(schema.documents.updatedAt, startUtc),
          lt(schema.documents.updatedAt, endUtc),
        ),
      )
      .groupBy(sql`1`),

    // Top 8 memo tags in year
    db.execute(
      sql`SELECT tag, count(*)::int AS count
          FROM ${schema.memos}, unnest(${schema.memos.tags}) AS tag
          WHERE ${schema.memos.archived} = false
            AND ${schema.memos.createdAt} >= ${startUtc}
            AND ${schema.memos.createdAt} < ${endUtc}
          GROUP BY tag
          ORDER BY count DESC, tag ASC
          LIMIT 8`,
    ),

    // Finance monthly income/expense
    db
      .select({
        month: sql<number>`extract(month from ${schema.financeTransactions.occurredOn})::int`,
        txType: schema.financeTransactions.txType,
        amountCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
        count: count(),
      })
      .from(schema.financeTransactions)
      .where(
        and(
          gte(schema.financeTransactions.occurredOn, startDate),
          lte(schema.financeTransactions.occurredOn, endDate),
        ),
      )
      .groupBy(sql`1`, schema.financeTransactions.txType),

    // Top 6 expense categories
    db
      .select({
        category: schema.financeTransactions.category,
        amountCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
      })
      .from(schema.financeTransactions)
      .where(
        and(
          eq(schema.financeTransactions.txType, "expense"),
          gte(schema.financeTransactions.occurredOn, startDate),
          lte(schema.financeTransactions.occurredOn, endDate),
        ),
      )
      .groupBy(schema.financeTransactions.category)
      .orderBy(desc(sql`coalesce(sum(${schema.financeTransactions.amountCents}), 0)`))
      .limit(6),

    // Workouts monthly
    db
      .select({
        month: sql<number>`extract(month from ${schema.workoutLogs.workoutDate})::int`,
        count: count(),
        minutes: sql<number>`coalesce(sum(${schema.workoutLogs.durationMin}), 0)::int`,
        calories: sql<number>`coalesce(sum(${schema.workoutLogs.calories}), 0)::int`,
      })
      .from(schema.workoutLogs)
      .where(
        and(
          gte(schema.workoutLogs.workoutDate, startDate),
          lte(schema.workoutLogs.workoutDate, endDate),
        ),
      )
      .groupBy(sql`1`),

    // Body metrics summary
    db
      .select({
        days: count(),
        avgWeightKg: sql<number | null>`avg(${schema.bodyMetrics.weightKg})::float8`,
        avgSleepHours: sql<number | null>`avg(${schema.bodyMetrics.sleepHours})::float8`,
      })
      .from(schema.bodyMetrics)
      .where(
        and(
          gte(schema.bodyMetrics.recordedOn, startDate),
          lte(schema.bodyMetrics.recordedOn, endDate),
        ),
      )
      .then((r) => r[0]),

    // Goals summary
    db
      .select({
        completedYear: sql<number>`count(*) FILTER (WHERE ${schema.goals.completedAt} >= ${startUtc} AND ${schema.goals.completedAt} < ${endUtc})::int`,
        activeCount: sql<number>`count(*) FILTER (WHERE ${schema.goals.status} = 'active')::int`,
        avgProgress: sql<number | null>`avg(${schema.goals.progress}) FILTER (WHERE ${schema.goals.status} = 'active')::float8`,
      })
      .from(schema.goals)
      .then((r) => r[0]),

    // Projects completed in year
    db
      .select({ value: count() })
      .from(schema.projects)
      .where(
        and(
          isNotNull(schema.projects.completedAt),
          gte(schema.projects.completedAt, startUtc),
          lt(schema.projects.completedAt, endUtc),
        ),
      )
      .then((r) => Number(r[0]?.value ?? 0)),

    // Periodic reviews in year
    db
      .select({
        count: count(),
        avgRating: sql<number | null>`avg(${schema.periodicReviews.rating})::float8`,
      })
      .from(schema.periodicReviews)
      .where(
        and(
          gte(schema.periodicReviews.startDate, startDate),
          lte(schema.periodicReviews.startDate, endDate),
        ),
      )
      .then((r) => r[0]),

    // Assets purchased in year
    db
      .select({
        count: count(),
        totalCents: sql<number>`coalesce(sum(${schema.assets.purchasePriceCents}), 0)::bigint`,
      })
      .from(schema.assets)
      .where(and(gte(schema.assets.purchaseDate, startDate), lte(schema.assets.purchaseDate, endDate)))
      .then((r) => r[0]),

    // In-use assets overall
    db
      .select({
        count: count(),
        totalCents: sql<number>`coalesce(sum(${schema.assets.purchasePriceCents}), 0)::bigint`,
      })
      .from(schema.assets)
      .where(eq(schema.assets.status, "in_use"))
      .then((r) => r[0]),

    // Archive overview
    db
      .select({
        type: schema.items.type,
        total: count(),
        completedYear: sql<number>`count(*) FILTER (WHERE ${schema.entries.status} = 'completed' AND ${schema.entries.finishedAt} >= ${startDate} AND ${schema.entries.finishedAt} <= ${endDate})::int`,
        totalTimeMin: sql<number>`coalesce(sum(${schema.entries.totalTimeMin}), 0)::bigint`,
        ratingSum: sql<number>`coalesce(sum(${schema.entries.rating}::float8) FILTER (WHERE ${schema.entries.rating} IS NOT NULL), 0)::float8`,
        ratingCount: sql<number>`count(${schema.entries.rating})::int`,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .groupBy(schema.items.type),

    // Archive monthly completions
    db
      .select({
        month: sql<number>`extract(month from ${schema.entries.finishedAt})::int`,
        count: count(),
      })
      .from(schema.entries)
      .where(
        and(
          eq(schema.entries.status, "completed"),
          gte(schema.entries.finishedAt, startDate),
          lte(schema.entries.finishedAt, endDate),
        ),
      )
      .groupBy(sql`1`),

    // Archive logs summary in year
    db
      .select({
        logCount: count(),
        loggedTimeMin: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::bigint`,
      })
      .from(schema.logs)
      .where(and(gte(schema.logs.occurredAt, startUtc), lt(schema.logs.occurredAt, endUtc)))
      .then((r) => r[0]),

    // Full-system heatmap in year
    workbenchActivityHeatmap(year, "all", dbArg ? db : undefined),
  ]);

  // Assemble tasks
  const monthlyTasks = zero12();
  let tasksCompleted = 0;
  for (const row of taskCompletedRows) {
    const idx = monthIndexFromNum(row.month);
    const c = Number(row.count) || 0;
    tasksCompleted += c;
    if (idx >= 0) monthlyTasks[idx] += c;
  }
  const byPriority: Record<TaskPriority, number> = { p1: 0, p2: 0, p3: 0, p4: 0 };
  for (const row of taskPriorityRows) {
    if (row.priority in byPriority) {
      byPriority[row.priority] = Number(row.count) || 0;
    }
  }

  // Assemble habits
  const monthlyCheckIns = zero12();
  let habitCheckIns = 0;
  for (const row of habitMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const c = Number(row.count) || 0;
    habitCheckIns += c;
    if (idx >= 0) monthlyCheckIns[idx] += c;
  }

  // Assemble focus
  const monthlyFocusMin = zero12();
  let focusSessions = 0;
  let focusTotalMin = 0;
  let coinsEarned = 0;
  for (const row of focusMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const s = Number(row.sessions) || 0;
    const m = Number(row.minutes) || 0;
    const coins = Number(row.coins) || 0;
    focusSessions += s;
    focusTotalMin += m;
    coinsEarned += coins;
    if (idx >= 0) monthlyFocusMin[idx] += m;
  }

  // Assemble notes
  const monthlyNotes = zero12();
  let memosCount = 0;
  let docsCount = 0;
  for (const row of memoMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const c = Number(row.count) || 0;
    memosCount += c;
    if (idx >= 0) monthlyNotes[idx] += c;
  }
  for (const row of docMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const c = Number(row.count) || 0;
    docsCount += c;
    if (idx >= 0) monthlyNotes[idx] += c;
  }
  const rawTagRows = Array.isArray(tagResult)
    ? tagResult
    : ((tagResult as { rows?: unknown[] } | null)?.rows ?? []);
  const topTags = rawTagRows
    .map((r) => {
      const rec = r as { tag?: unknown; count?: unknown };
      return {
        tag: String(rec.tag ?? ""),
        count: Number(rec.count ?? 0),
      };
    })
    .filter((t) => t.tag.length > 0 && t.count > 0);

  // Assemble finance
  const financeMonthly = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    label: `${idx + 1}月`,
    incomeCents: 0,
    expenseCents: 0,
  }));
  let incomeCents = 0;
  let expenseCents = 0;
  let txCount = 0;
  for (const row of financeMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const amount = Number(row.amountCents) || 0;
    const c = Number(row.count) || 0;
    txCount += c;
    if (row.txType === "income") {
      incomeCents += amount;
      if (idx >= 0) financeMonthly[idx]!.incomeCents += amount;
    } else if (row.txType === "expense") {
      expenseCents += amount;
      if (idx >= 0) financeMonthly[idx]!.expenseCents += amount;
    }
  }

  // Assemble health
  const monthlyWorkoutMin = zero12();
  let workouts = 0;
  let workoutMin = 0;
  let calories = 0;
  for (const row of workoutMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    const c = Number(row.count) || 0;
    const m = Number(row.minutes) || 0;
    const cal = Number(row.calories) || 0;
    workouts += c;
    workoutMin += m;
    calories += cal;
    if (idx >= 0) monthlyWorkoutMin[idx] += m;
  }

  // Assemble archive
  const archiveTotals: Record<SectionKey, number> = { games: 0, movies: 0, anime: 0, books: 0 };
  const archiveCompletedThisYear: Record<SectionKey, number> = {
    games: 0,
    movies: 0,
    anime: 0,
    books: 0,
  };
  let archiveTimeMin = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  for (const row of archiveTypeRows) {
    const section = TYPE_TO_SECTION.get(row.type);
    if (section) {
      archiveTotals[section] += Number(row.total) || 0;
      archiveCompletedThisYear[section] += Number(row.completedYear) || 0;
    }
    archiveTimeMin += Number(row.totalTimeMin) || 0;
    ratingSum += Number(row.ratingSum) || 0;
    ratingCount += Number(row.ratingCount) || 0;
  }
  const archiveMonthlyCompleted = zero12();
  for (const row of archiveMonthlyRows) {
    const idx = monthIndexFromNum(row.month);
    if (idx >= 0) archiveMonthlyCompleted[idx] += Number(row.count) || 0;
  }
  const totalArchiveCompletedYear = SECTION_KEYS.reduce(
    (sum, k) => sum + archiveCompletedThisYear[k],
    0,
  );

  // Assemble heatmap & monthly totals
  const activeDates = heatmap.filter((d) => d.count > 0).map((d) => d.date);
  const activeDays = activeDates.length;
  const longestStreak = computeLongestDayStreak(activeDates);
  const totalEvents = heatmap.reduce((sum, d) => sum + d.count, 0);

  const monthEvents = zero12();
  for (const day of heatmap) {
    const idx = monthIndexFromNum(day.date.slice(5, 7));
    if (idx >= 0) monthEvents[idx] += day.count;
  }
  let busiestMonth: WorkbenchYearStats["busiestMonth"] = null;
  for (let i = 0; i < 12; i += 1) {
    const ev = monthEvents[i] ?? 0;
    if (ev > 0 && (!busiestMonth || ev > busiestMonth.events)) {
      busiestMonth = { month: i + 1, label: `${i + 1}月`, events: ev };
    }
  }

  const monthlyOutput = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    label: `${idx + 1}月`,
    tasks: monthlyTasks[idx] ?? 0,
    notes: monthlyNotes[idx] ?? 0,
    archive: archiveMonthlyCompleted[idx] ?? 0,
    focusHours: Number(((monthlyFocusMin[idx] ?? 0) / 60).toFixed(1)),
    workoutHours: Number(((monthlyWorkoutMin[idx] ?? 0) / 60).toFixed(1)),
  }));

  const archiveLogsCount = Number(archiveLogSummaryRow?.logCount ?? 0);
  const metricDays = Number(metricSummaryRow?.days ?? 0);
  const growthTotal =
    Number(goalSummaryRow?.completedYear ?? 0) +
    projectCompletedCount +
    Number(reviewSummaryRow?.count ?? 0);

  const moduleDistribution = [
    { name: "待办完成", value: tasksCompleted, color: "#007AFF" },
    { name: "习惯打卡", value: habitCheckIns, color: "#34C759" },
    { name: "笔记文档", value: memosCount + docsCount, color: "#FF9500" },
    { name: "专注番茄", value: focusSessions, color: "#AF52DE" },
    { name: "财务记账", value: txCount, color: "#10B981" },
    { name: "健康运动", value: workouts + metricDays, color: "#FF2D55" },
    { name: "目标复盘", value: growthTotal, color: "#0EA5E9" },
    { name: "兴趣档案", value: archiveLogsCount, color: "#EC4899" },
  ].filter((d) => d.value > 0);

  return {
    year,
    tasks: {
      completed: tasksCompleted,
      created: taskCreatedCount,
      openNow: taskOpenCount,
      byPriority,
      monthlyCompleted: monthlyTasks,
    },
    habits: {
      checkIns: habitCheckIns,
      activeHabits: habitActiveCount,
      activeDays: habitActiveDaysCount,
      topHabits: habitTopRows.map((h) => ({
        id: h.id,
        title: h.title,
        color: h.color,
        unit: h.unit,
        count: Number(h.count) || 0,
      })),
      monthlyCheckIns,
    },
    focus: {
      sessions: focusSessions,
      totalMin: focusTotalMin,
      coinsEarned,
      avgSessionMin: focusSessions ? Math.round(focusTotalMin / focusSessions) : 0,
      monthlyMin: monthlyFocusMin,
    },
    notes: {
      memos: memosCount,
      docsUpdated: docsCount,
      topTags,
      monthlyNotes,
    },
    finance: {
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
      txCount,
      topExpenseCategories: financeExpenseCatRows.map((r) => ({
        category: r.category,
        amountCents: Number(r.amountCents) || 0,
      })),
      monthly: financeMonthly,
    },
    health: {
      workouts,
      workoutMin,
      calories,
      metricDays,
      avgWeightKg:
        metricSummaryRow?.avgWeightKg !== null && metricSummaryRow?.avgWeightKg !== undefined
          ? Number(Number(metricSummaryRow.avgWeightKg).toFixed(1))
          : null,
      avgSleepHours:
        metricSummaryRow?.avgSleepHours !== null && metricSummaryRow?.avgSleepHours !== undefined
          ? Number(Number(metricSummaryRow.avgSleepHours).toFixed(1))
          : null,
      monthlyWorkoutMin,
    },
    growth: {
      goalsCompleted: Number(goalSummaryRow?.completedYear ?? 0),
      activeGoals: Number(goalSummaryRow?.activeCount ?? 0),
      activeGoalsAvgProgress: Math.round(Number(goalSummaryRow?.avgProgress ?? 0)),
      projectsCompleted: projectCompletedCount,
      reviewsCount: Number(reviewSummaryRow?.count ?? 0),
      reviewsAvgRating:
        reviewSummaryRow?.avgRating !== null && reviewSummaryRow?.avgRating !== undefined
          ? Number(Number(reviewSummaryRow.avgRating).toFixed(1))
          : null,
    },
    assets: {
      purchasedCount: Number(assetPurchasedRow?.count ?? 0),
      purchasedCents: Number(assetPurchasedRow?.totalCents ?? 0),
      inUseCount: Number(assetInUseRow?.count ?? 0),
      inUseCents: Number(assetInUseRow?.totalCents ?? 0),
    },
    archive: {
      totals: archiveTotals,
      completedThisYear: archiveCompletedThisYear,
      totalCompletedThisYear: totalArchiveCompletedYear,
      totalTimeMin: archiveTimeMin,
      loggedTimeMin: Number(archiveLogSummaryRow?.loggedTimeMin ?? 0),
      logCount: archiveLogsCount,
      averageRating: ratingCount ? ratingSum / ratingCount : null,
      monthlyCompleted: archiveMonthlyCompleted,
    },
    heatmap,
    activeDays,
    longestStreak,
    totalEvents,
    busiestMonth,
    monthlyOutput,
    moduleDistribution,
  };
  };

  if (!dbArg) {
    return getOrLoadPageSnapshot(db, `workbench-stats:${year}`, 30_000, load, true);
  }
  return load();
}
