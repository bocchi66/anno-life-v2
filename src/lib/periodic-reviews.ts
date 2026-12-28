import { and, count, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type {
  PeriodicReview,
  ReviewMetricsSnapshot,
  ReviewPeriodType,
} from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseYmd(ymd: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function formatUtcYmd(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addDaysYmdUtc(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(toDateOnly(ymd));
  if (!parsed) return ymd;
  return formatUtcYmd(
    new Date(Date.UTC(parsed[0], parsed[1] - 1, parsed[2] + deltaDays)),
  );
}

function diffDaysYmdUtc(startYmd: string, endYmd: string): number {
  const p1 = parseYmd(startYmd);
  const p2 = parseYmd(endYmd);
  if (!p1 || !p2) return 1;
  const ms =
    Date.UTC(p2[0], p2[1] - 1, p2[2]) - Date.UTC(p1[0], p1[1] - 1, p1[2]);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

export function getIsoWeekInfo(ymd: string): { year: number; week: number } {
  const parsed = parseYmd(toDateOnly(ymd));
  if (!parsed) return { year: new Date().getUTCFullYear(), week: 1 };
  const dt = new Date(Date.UTC(parsed[0], parsed[1] - 1, parsed[2]));
  const monOffset = (dt.getUTCDay() + 6) % 7;
  const thu = new Date(dt.getTime() + (3 - monOffset) * 86_400_000);
  const isoYear = thu.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Offset = (jan4.getUTCDay() + 6) % 7;
  const jan4Thu = new Date(jan4.getTime() + (3 - jan4Offset) * 86_400_000);
  const week =
    1 + Math.round((thu.getTime() - jan4Thu.getTime()) / (7 * 86_400_000));
  return { year: isoYear, week };
}

export function getCurrentPeriodKey(
  periodType: ReviewPeriodType,
  refYmd = todayISO(),
): string {
  const norm = toDateOnly(refYmd) || todayISO();
  const parsed = parseYmd(norm)!;
  const [year, month] = parsed;

  if (periodType === "weekly") {
    const iso = getIsoWeekInfo(norm);
    return `${iso.year}-W${pad2(iso.week)}`;
  }
  if (periodType === "monthly") {
    return `${year}-${pad2(month)}`;
  }
  if (periodType === "quarterly") {
    const quarter = Math.floor((month - 1) / 3) + 1;
    return `${year}-Q${quarter}`;
  }
  return String(year);
}

export function resolvePeriodBounds(
  periodType: ReviewPeriodType,
  periodKey: string,
): { startDate: string; endDate: string; defaultTitle: string } {
  const key = periodKey.trim();

  if (periodType === "weekly") {
    const m = /^(\d{4})-W(\d{2})$/.exec(key);
    if (!m) throw new Error("周复盘标识格式不合法，需为 YYYY-Www");
    const year = Number(m[1]);
    const week = Number(m[2]);
    if (week < 1 || week > 53) {
      throw new Error("周复盘周数范围不合法（1-53）");
    }
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const jan4Offset = (jan4.getUTCDay() + 6) % 7;
    const week1MondayMs = jan4.getTime() - jan4Offset * 86_400_000;
    const startMs = week1MondayMs + (week - 1) * 7 * 86_400_000;
    const startDate = formatUtcYmd(new Date(startMs));
    const endDate = formatUtcYmd(new Date(startMs + 6 * 86_400_000));
    const check = getIsoWeekInfo(startDate);
    if (check.year !== year || check.week !== week) {
      throw new Error(`周期标识 ${key} 超出该年有效 ISO 周数，格式不合法`);
    }
    return {
      startDate,
      endDate,
      defaultTitle: `${year} 年第 ${week} 周复盘`,
    };
  }

  if (periodType === "monthly") {
    const m = /^(\d{4})-(\d{2})$/.exec(key);
    if (!m) throw new Error("月复盘标识格式不合法，需为 YYYY-MM");
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (month < 1 || month > 12) {
      throw new Error("月复盘月份格式不合法（01-12）");
    }
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      startDate: `${year}-${pad2(month)}-01`,
      endDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
      defaultTitle: `${year} 年 ${month} 月复盘`,
    };
  }

  if (periodType === "quarterly") {
    const m = /^(\d{4})-Q([1-4])$/.exec(key);
    if (!m) throw new Error("季度复盘标识格式不合法，需为 YYYY-Q1~Q4");
    const year = Number(m[1]);
    const quarter = Number(m[2]);
    const startMonth = (quarter - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
    return {
      startDate: `${year}-${pad2(startMonth)}-01`,
      endDate: `${year}-${pad2(endMonth)}-${pad2(lastDay)}`,
      defaultTitle: `${year} 年 Q${quarter} 季度复盘`,
    };
  }

  const m = /^(\d{4})$/.exec(key);
  if (!m) throw new Error("年度复盘标识格式不合法，需为 YYYY");
  const year = Number(m[1]);
  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    defaultTitle: `${year} 年度复盘`,
  };
}

export function resolveReviewTimeBounds(
  startDate: string,
  endDate: string,
  tzOffset?: string,
): { rangeStart: Date; rangeEndExclusive: Date } {
  const suffix = tzOffset?.trim() ?? "";
  const nextDay = addDaysYmdUtc(endDate, 1);
  return {
    rangeStart: new Date(`${startDate}T00:00:00${suffix}`),
    rangeEndExclusive: new Date(`${nextDay}T00:00:00${suffix}`),
  };
}

export async function computeReviewMetricsSnapshot(
  startDate: string,
  endDate: string,
  dbArg?: DB,
  tzOffset?: string,
): Promise<ReviewMetricsSnapshot> {
  const db = dbArg ?? (await getDb());
  const { rangeStart, rangeEndExclusive } = resolveReviewTimeBounds(startDate, endDate, tzOffset);
  const periodDays = diffDaysYmdUtc(startDate, endDate);

  const [
    [{ value: tasksCompleted }],
    [{ value: tasksCreated }],
    [{ value: habitCheckIns }],
    activeHabits,
    [{ value: memosCreated }],
    [{ value: docsUpdated }],
    [{ value: archiveCompleted }],
    [{ value: archiveLoggedMin }],
    activeGoals,
    [{ value: projectsCompleted }],
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(schema.tasks)
      .where(
        and(
          eq(schema.tasks.status, "done"),
          gte(schema.tasks.completedAt, rangeStart),
          lt(schema.tasks.completedAt, rangeEndExclusive),
        ),
      ),
    db
      .select({ value: count() })
      .from(schema.tasks)
      .where(
        and(
          gte(schema.tasks.createdAt, rangeStart),
          lt(schema.tasks.createdAt, rangeEndExclusive),
        ),
      ),
    db
      .select({
        value: sql<number>`coalesce(sum(${schema.habitLogs.count}), 0)::int`,
      })
      .from(schema.habitLogs)
      .where(
        and(
          gte(schema.habitLogs.logDate, startDate),
          lte(schema.habitLogs.logDate, endDate),
        ),
      ),
    db
      .select({
        frequencyType: schema.habits.frequencyType,
        targetPerPeriod: schema.habits.targetPerPeriod,
      })
      .from(schema.habits)
      .where(eq(schema.habits.archived, false)),
    db
      .select({ value: count() })
      .from(schema.memos)
      .where(
        and(
          eq(schema.memos.archived, false),
          gte(schema.memos.createdAt, rangeStart),
          lt(schema.memos.createdAt, rangeEndExclusive),
        ),
      ),
    db
      .select({ value: count() })
      .from(schema.documents)
      .where(
        and(
          eq(schema.documents.archived, false),
          gte(schema.documents.updatedAt, rangeStart),
          lt(schema.documents.updatedAt, rangeEndExclusive),
        ),
      ),
    db
      .select({ value: count() })
      .from(schema.entries)
      .where(
        and(
          eq(schema.entries.status, "completed"),
          gte(schema.entries.finishedAt, startDate),
          lte(schema.entries.finishedAt, endDate),
        ),
      ),
    db
      .select({
        value: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
      })
      .from(schema.logs)
      .where(
        and(
          gte(schema.logs.occurredAt, rangeStart),
          lt(schema.logs.occurredAt, rangeEndExclusive),
        ),
      ),
    db
      .select({ progress: schema.goals.progress })
      .from(schema.goals)
      .where(eq(schema.goals.status, "active")),
    db
      .select({ value: count() })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.status, "completed"),
          gte(schema.projects.completedAt, rangeStart),
          lt(schema.projects.completedAt, rangeEndExclusive),
        ),
      ),
  ]);

  const habitTargetTotal = activeHabits.reduce((sum, h) => {
    const target = Math.max(1, h.targetPerPeriod || 1);
    if (h.frequencyType === "monthly") {
      return sum + Math.max(1, Math.round((periodDays / 30) * target));
    }
    if (h.frequencyType === "weekly") {
      return sum + Math.max(1, Math.round((periodDays / 7) * target));
    }
    return sum + target * periodDays;
  }, 0);

  const activeGoalsAvgProgress =
    activeGoals.length > 0
      ? Math.round(
          activeGoals.reduce((sum, g) => sum + g.progress, 0) / activeGoals.length,
        )
      : 0;

  return {
    tasksCompleted: Number(tasksCompleted ?? 0),
    tasksCreated: Number(tasksCreated ?? 0),
    habitCheckIns: Number(habitCheckIns ?? 0),
    habitTargetTotal,
    memosCreated: Number(memosCreated ?? 0),
    docsUpdated: Number(docsUpdated ?? 0),
    archiveCompleted: Number(archiveCompleted ?? 0),
    archiveLoggedMin: Number(archiveLoggedMin ?? 0),
    activeGoalsAvgProgress,
    projectsCompleted: Number(projectsCompleted ?? 0),
    capturedAt: new Date().toISOString(),
  };
}

export async function listPeriodicReviews(
  periodType?: ReviewPeriodType,
  dbArg?: DB,
): Promise<PeriodicReview[]> {
  const db = dbArg ?? (await getDb());
  return db
    .select()
    .from(schema.periodicReviews)
    .where(periodType ? eq(schema.periodicReviews.periodType, periodType) : undefined)
    .orderBy(desc(schema.periodicReviews.startDate), desc(schema.periodicReviews.createdAt));
}

export async function getPeriodicReviewById(
  id: string,
  dbArg?: DB,
): Promise<PeriodicReview | null> {
  const db = dbArg ?? (await getDb());
  const [review] = await db
    .select()
    .from(schema.periodicReviews)
    .where(eq(schema.periodicReviews.id, id))
    .limit(1);
  return review ?? null;
}

export async function createOrGetPeriodicReview(
  input: { periodType: ReviewPeriodType; periodKey: string; title?: string },
  dbArg?: DB,
): Promise<{ review: PeriodicReview; created: boolean }> {
  const db = dbArg ?? (await getDb());
  const trimmedKey = input.periodKey.trim();
  const bounds = resolvePeriodBounds(input.periodType, trimmedKey);

  const [existing] = await db
    .select()
    .from(schema.periodicReviews)
    .where(
      and(
        eq(schema.periodicReviews.periodType, input.periodType),
        eq(schema.periodicReviews.periodKey, trimmedKey),
      ),
    )
    .limit(1);

  if (existing) {
    return { review: existing, created: false };
  }

  const snapshot = await computeReviewMetricsSnapshot(bounds.startDate, bounds.endDate, db);
  const inserted = await db
    .insert(schema.periodicReviews)
    .values({
      periodType: input.periodType,
      periodKey: trimmedKey,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      title: input.title?.trim() || bounds.defaultTitle,
      metricsSnapshot: snapshot,
    })
    .onConflictDoNothing({
      target: [schema.periodicReviews.periodType, schema.periodicReviews.periodKey],
    })
    .returning();

  if (inserted[0]) {
    return { review: inserted[0], created: true };
  }

  const [winner] = await db
    .select()
    .from(schema.periodicReviews)
    .where(
      and(
        eq(schema.periodicReviews.periodType, input.periodType),
        eq(schema.periodicReviews.periodKey, trimmedKey),
      ),
    )
    .limit(1);

  if (!winner) {
    throw new Error("创建或读取周期复盘失败");
  }
  return { review: winner, created: false };
}

export async function refreshReviewMetrics(
  id: string,
  dbArg?: DB,
): Promise<PeriodicReview | null> {
  const db = dbArg ?? (await getDb());
  const existing = await getPeriodicReviewById(id, db);
  if (!existing) return null;

  const startDate = toDateOnly(existing.startDate);
  const endDate = toDateOnly(existing.endDate);
  const snapshot = await computeReviewMetricsSnapshot(startDate, endDate, db);

  const [updated] = await db
    .update(schema.periodicReviews)
    .set({ metricsSnapshot: snapshot, updatedAt: new Date() })
    .where(eq(schema.periodicReviews.id, id))
    .returning();

  return updated ?? null;
}
