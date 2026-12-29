import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import {
  LIFE_CALENDAR_CATEGORIES,
  LIFE_CALENDAR_CATEGORY_MAP,
  isValidMonthKey,
  monthRangeForCalendar,
  type LifeCalendarCategory,
  type LifeCalendarEvent,
  type LifeCalendarMonthPayload,
} from "@/features/calendar/types";
import { TYPE_META, entryDetailHref, sectionOf } from "@/lib/media";
import { getOrLoadPageSnapshot } from "@/lib/perf-cache";
import { toDateOnly } from "@/lib/utils";

const APP_TZ = process.env.TZ?.trim() || "Asia/Shanghai";

const TZ_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const LOG_KIND_LABEL: Record<string, string> = {
  watch: "观影记录",
  episode_watch: "追番/追剧",
  read_session: "阅读记录",
  status_change: "状态变更",
  note: "记录笔记",
};

const REVIEW_PERIOD_LABEL: Record<string, string> = {
  weekly: "周度复盘",
  monthly: "月度复盘",
  quarterly: "季度复盘",
  yearly: "年度复盘",
};

function formatInTz(dateInput: Date | string | null | undefined): {
  ymd: string;
  hm: string;
  sortKey: number;
} | null {
  if (!dateInput) return null;
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return null;

  const parts = TZ_FORMATTER.formatToParts(d);
  let year = "";
  let month = "";
  let day = "";
  let hour = "00";
  let minute = "00";
  for (const p of parts) {
    if (p.type === "year") year = p.value;
    else if (p.type === "month") month = p.value;
    else if (p.type === "day") day = p.value;
    else if (p.type === "hour") hour = p.value === "24" ? "00" : p.value;
    else if (p.type === "minute") minute = p.value;
  }
  if (!year || !month || !day) return null;

  return {
    ymd: `${year}-${month}-${day}`,
    hm: `${hour}:${minute}`,
    sortKey: Number(hour) * 60 + Number(minute),
  };
}

function currentMonthKeyInTz(): string {
  const formatted = formatInTz(new Date());
  return formatted ? formatted.ymd.slice(0, 7) : new Date().toISOString().slice(0, 7);
}

function currentYmdInTz(): string {
  const formatted = formatInTz(new Date());
  return formatted ? formatted.ymd : new Date().toISOString().slice(0, 10);
}

function formatYuanFromCents(cents: number): string {
  return (Math.abs(cents) / 100).toFixed(2).replace(/\.00$/, "");
}

function memoPreview(content: string): string {
  const firstLine =
    content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  return firstLine.length > 56 ? `${firstLine.slice(0, 56)}…` : firstLine || "空白 Memo";
}

export async function getLifeCalendarMonth(
  rawMonth?: string | null,
  dbOverride?: DB,
): Promise<LifeCalendarMonthPayload> {
  const db = dbOverride ?? (await getDb());
  const month = rawMonth && isValidMonthKey(rawMonth) ? rawMonth : currentMonthKeyInTz();
  const todayYmd = currentYmdInTz();

  const load = async (): Promise<LifeCalendarMonthPayload> => {
    const mondayGrid = monthRangeForCalendar(month, "monday");
  const sundayGrid = monthRangeForCalendar(month, "sunday");
  const gridStart = mondayGrid.gridStart;
  const gridEnd = mondayGrid.gridEnd;
  const queryGridStart =
    mondayGrid.gridStart < sundayGrid.gridStart
      ? mondayGrid.gridStart
      : sundayGrid.gridStart;
  const queryGridEnd =
    mondayGrid.gridEnd > sundayGrid.gridEnd
      ? mondayGrid.gridEnd
      : sundayGrid.gridEnd;

  // Pad ±1 day on UTC range so timezone conversion stays exact on month/grid edges.
  const queryFrom = new Date(Date.parse(`${queryGridStart}T00:00:00Z`) - 86_400_000);
  const queryTo = new Date(Date.parse(`${queryGridEnd}T23:59:59.999Z`) + 86_400_000);

  const [
    logRows,
    reviewRows,
    milestoneEntryRows,
    taskRows,
    memoRows,
    docRows,
    habitLogRows,
    periodicReviewRows,
    financeRows,
    assetRows,
    bodyMetricRows,
    workoutRows,
    focusRows,
    redeemLedgerRows,
  ] = await Promise.all([
    db
      .select({
        log: schema.logs,
        entry: schema.entries,
        item: schema.items,
      })
      .from(schema.logs)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(gte(schema.logs.occurredAt, queryFrom), lte(schema.logs.occurredAt, queryTo))),

    db
      .select({
        review: schema.reviews,
        entry: schema.entries,
        item: schema.items,
      })
      .from(schema.reviews)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.reviews.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(
        and(gte(schema.reviews.createdAt, queryFrom), lte(schema.reviews.createdAt, queryTo)),
      ),

    db
      .select({
        entry: schema.entries,
        item: schema.items,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(
        or(
          and(
            gte(schema.entries.startedAt, queryGridStart),
            lte(schema.entries.startedAt, queryGridEnd),
          ),
          and(
            gte(schema.entries.finishedAt, queryGridStart),
            lte(schema.entries.finishedAt, queryGridEnd),
          ),
        ),
      ),

    db
      .select()
      .from(schema.tasks)
      .where(
        or(
          and(
            eq(schema.tasks.status, "done"),
            gte(schema.tasks.completedAt, queryFrom),
            lte(schema.tasks.completedAt, queryTo),
          ),
          and(
            inArray(schema.tasks.status, ["todo", "in_progress"]),
            gte(schema.tasks.dueDate, queryGridStart),
            lte(schema.tasks.dueDate, queryGridEnd),
          ),
        ),
      ),

    db
      .select()
      .from(schema.memos)
      .where(
        and(
          eq(schema.memos.archived, false),
          gte(schema.memos.createdAt, queryFrom),
          lte(schema.memos.createdAt, queryTo),
        ),
      ),

    db
      .select()
      .from(schema.documents)
      .where(
        and(
          eq(schema.documents.archived, false),
          gte(schema.documents.updatedAt, queryFrom),
          lte(schema.documents.updatedAt, queryTo),
        ),
      ),

    db
      .select({
        log: schema.habitLogs,
        habit: schema.habits,
      })
      .from(schema.habitLogs)
      .innerJoin(schema.habits, eq(schema.habits.id, schema.habitLogs.habitId))
      .where(
        and(
          gte(schema.habitLogs.logDate, queryGridStart),
          lte(schema.habitLogs.logDate, queryGridEnd),
        ),
      ),

    db
      .select()
      .from(schema.periodicReviews)
      .where(
        and(
          gte(schema.periodicReviews.updatedAt, queryFrom),
          lte(schema.periodicReviews.updatedAt, queryTo),
        ),
      ),

    db
      .select()
      .from(schema.financeTransactions)
      .where(
        and(
          gte(schema.financeTransactions.occurredOn, queryGridStart),
          lte(schema.financeTransactions.occurredOn, queryGridEnd),
        ),
      ),

    db
      .select()
      .from(schema.assets)
      .where(
        and(
          gte(schema.assets.purchaseDate, queryGridStart),
          lte(schema.assets.purchaseDate, queryGridEnd),
        ),
      ),

    db
      .select()
      .from(schema.bodyMetrics)
      .where(
        and(
          gte(schema.bodyMetrics.recordedOn, queryGridStart),
          lte(schema.bodyMetrics.recordedOn, queryGridEnd),
        ),
      ),

    db
      .select()
      .from(schema.workoutLogs)
      .where(
        and(
          gte(schema.workoutLogs.workoutDate, queryGridStart),
          lte(schema.workoutLogs.workoutDate, queryGridEnd),
        ),
      ),

    db
      .select()
      .from(schema.focusSessions)
      .where(
        and(
          gte(schema.focusSessions.startedAt, queryFrom),
          lte(schema.focusSessions.startedAt, queryTo),
        ),
      ),

    db
      .select()
      .from(schema.coinLedger)
      .where(
        and(
          eq(schema.coinLedger.sourceType, "shop_redeem"),
          gte(schema.coinLedger.createdAt, queryFrom),
          lte(schema.coinLedger.createdAt, queryTo),
        ),
      ),
  ]);

  const events: LifeCalendarEvent[] = [];
  const loggedEntryDates = new Set<string>();

  const colorOf = (cat: LifeCalendarCategory) => LIFE_CALENDAR_CATEGORY_MAP[cat].color;
  const inGrid = (ymd: string) => ymd >= queryGridStart && ymd <= queryGridEnd;

  // 1. Archive logs
  for (const { log, entry, item } of logRows) {
    const dt = formatInTz(log.occurredAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    loggedEntryDates.add(`${entry.id}|${dt.ymd}`);

    const section = sectionOf(item.type);
    const typeLabel = TYPE_META[item.type]?.label ?? item.type;
    let badge = LOG_KIND_LABEL[log.kind] ?? "档案记录";
    if (log.kind === "episode_watch" && log.progressTo != null) {
      badge = `第 ${log.progressTo} 集`;
    } else if (log.kind === "read_session" && log.progressTo != null) {
      badge = `读至 ${log.progressTo} 页`;
    }

    const detailParts = [typeLabel];
    if (log.durationMin && log.durationMin > 0) detailParts.push(`${log.durationMin} 分钟`);
    if (log.content?.trim()) detailParts.push(log.content.trim().slice(0, 48));

    events.push({
      id: `archive-log-${log.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "archive",
      title: item.title,
      subtitle: detailParts.join(" · "),
      badge,
      href: entryDetailHref(section.key, item.id),
      coverUrl: item.coverUrl,
      mediaType: item.type,
      accentColor: colorOf("archive"),
      sortKey: dt.sortKey,
      dedupeKey: `archive:${entry.id}`,
      itemTitle: item.title,
      logKind: log.kind,
      progressTo: log.progressTo ?? null,
    });
  }

  // 1b. Archive long reviews
  for (const { review, entry, item } of reviewRows) {
    const dt = formatInTz(review.createdAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    const section = sectionOf(item.type);
    const preview = review.body.replace(/\s+/g, " ").trim().slice(0, 56);
    events.push({
      id: `archive-review-${review.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "archive",
      title: review.title ? `《${item.title}》${review.title}` : `《${item.title}》长评`,
      subtitle: review.ratingSnapshot ? `${review.ratingSnapshot} 分 · ${preview}` : preview,
      badge: "长评",
      href: entryDetailHref(section.key, item.id),
      coverUrl: item.coverUrl,
      mediaType: item.type,
      accentColor: colorOf("archive"),
      sortKey: dt.sortKey,
      dedupeKey: `archive:${entry.id}`,
      itemTitle: item.title,
      logKind: "review",
      progressTo: null,
    });
  }

  // 1c. Archive started/finished milestones (deduplicated against logs on same entry+day)
  for (const { entry, item } of milestoneEntryRows) {
    const section = sectionOf(item.type);
    const startedYmd = toDateOnly(entry.startedAt);
    const finishedYmd = toDateOnly(entry.finishedAt);

    if (startedYmd && inGrid(startedYmd) && !loggedEntryDates.has(`${entry.id}|${startedYmd}`)) {
      events.push({
        id: `archive-start-${entry.id}`,
        date: startedYmd,
        time: null,
        category: "archive",
        title: item.title,
        subtitle: `${TYPE_META[item.type]?.label ?? item.type} · 开始记录`,
        badge: section.key === "games" ? "开玩" : section.key === "books" ? "开读" : "开看",
        href: entryDetailHref(section.key, item.id),
        coverUrl: item.coverUrl,
        mediaType: item.type,
        accentColor: colorOf("archive"),
        sortKey: 24 * 60 + 10,
        dedupeKey: `archive:${entry.id}`,
        itemTitle: item.title,
        logKind: "milestone_start",
        progressTo: null,
      });
    }

    if (finishedYmd && inGrid(finishedYmd) && !loggedEntryDates.has(`${entry.id}|${finishedYmd}`)) {
      events.push({
        id: `archive-finish-${entry.id}`,
        date: finishedYmd,
        time: null,
        category: "archive",
        title: item.title,
        subtitle: entry.rating ? `评分 ${entry.rating}` : `${TYPE_META[item.type]?.label ?? item.type} · 标记完成`,
        badge: section.key === "games" ? "通关" : section.key === "books" ? "读完" : "看完",
        href: entryDetailHref(section.key, item.id),
        coverUrl: item.coverUrl,
        mediaType: item.type,
        accentColor: colorOf("archive"),
        sortKey: 24 * 60 + 11,
        dedupeKey: `archive:${entry.id}`,
        itemTitle: item.title,
        logKind: "milestone_finish",
        progressTo: null,
      });
    }
  }

  // 2. Tasks (completed + open due dates)
  for (const task of taskRows) {
    if (task.status === "done") {
      const dt = formatInTz(task.completedAt);
      if (!dt || !inGrid(dt.ymd)) continue;
      events.push({
        id: `task-done-${task.id}`,
        date: dt.ymd,
        time: dt.hm,
        category: "tasks",
        title: task.title,
        subtitle: task.tags.length ? task.tags.map((t) => `#${t}`).join(" ") : "任务已完成",
        badge: "已完成",
        href: "/tasks",
        accentColor: colorOf("tasks"),
        sortKey: dt.sortKey,
      });
    } else if (task.status === "todo" || task.status === "in_progress") {
      const due = toDateOnly(task.dueDate);
      if (!due || !inGrid(due)) continue;
      const timed = !task.isAllDay && task.startAt ? formatInTz(task.startAt) : null;
      events.push({
        id: `task-due-${task.id}`,
        date: due,
        time: timed ? timed.hm : null,
        category: "tasks",
        title: task.title,
        subtitle: `${task.priority.toUpperCase()} · ${task.status === "in_progress" ? "进行中计划" : "当日到期"}`,
        badge: task.status === "in_progress" ? "进行中" : "待完成",
        href: "/tasks",
        accentColor: colorOf("tasks"),
        sortKey: timed ? timed.sortKey : 24 * 60 + 20,
      });
    }
  }

  // 3. Memos
  for (const memo of memoRows) {
    const dt = formatInTz(memo.createdAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    events.push({
      id: `memo-${memo.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "memos",
      title: memoPreview(memo.content),
      subtitle: memo.tags.length ? memo.tags.map((t) => `#${t}`).join(" ") : "闪念笔记",
      badge: memo.pinned ? "置顶 Memo" : "Memo",
      href: `/memos?date=${dt.ymd}`,
      accentColor: colorOf("memos"),
      sortKey: dt.sortKey,
    });
  }

  // 4. Documents
  for (const doc of docRows) {
    const dt = formatInTz(doc.updatedAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    events.push({
      id: `doc-${doc.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "docs",
      title: doc.title,
      subtitle: doc.tags.length ? doc.tags.map((t) => `#${t}`).join(" ") : "长文档更新",
      badge: doc.category,
      href: `/memos/docs/${doc.id}`,
      accentColor: colorOf("docs"),
      sortKey: dt.sortKey,
    });
  }

  // 5. Habit logs
  for (const { log, habit } of habitLogRows) {
    const d = toDateOnly(log.logDate);
    if (!d || !inGrid(d)) continue;
    const countText =
      log.count > 1 ? `×${log.count}${habit.unit ? ` ${habit.unit}` : ""}` : habit.unit ? `1 ${habit.unit}` : null;
    events.push({
      id: `habit-${log.id}`,
      date: d,
      time: null,
      category: "habits",
      title: habit.title,
      subtitle: log.note?.trim() || countText || "完成当日习惯目标",
      badge: "打卡",
      href: "/habits",
      accentColor: colorOf("habits"),
      sortKey: 24 * 60 + 30,
    });
  }

  // 6. Periodic reviews
  for (const rev of periodicReviewRows) {
    const dt = formatInTz(rev.updatedAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    events.push({
      id: `review-${rev.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "reviews",
      title: rev.title,
      subtitle: `${rev.startDate} ~ ${rev.endDate}${rev.rating ? ` · ${rev.rating}/5★` : ""}`,
      badge: REVIEW_PERIOD_LABEL[rev.periodType] ?? "复盘",
      href: `/reviews/${rev.id}`,
      accentColor: colorOf("reviews"),
      sortKey: dt.sortKey,
    });
  }

  // 7. Finance transactions
  for (const tx of financeRows) {
    const d = toDateOnly(tx.occurredOn);
    if (!d || !inGrid(d)) continue;
    const sign = tx.txType === "income" ? "+" : tx.txType === "expense" ? "-" : "⇄";
    const typeBadge = tx.txType === "income" ? "收入" : tx.txType === "expense" ? "支出" : "转账";
    const detail = [tx.counterparty, tx.accountName, tx.note].filter(Boolean).join(" · ");
    events.push({
      id: `finance-${tx.id}`,
      date: d,
      time: null,
      category: "finance",
      title: `${sign}¥${formatYuanFromCents(tx.amountCents)} · ${tx.category}`,
      subtitle: detail || tx.accountName,
      badge: typeBadge,
      href: `/finance?month=${d.slice(0, 7)}`,
      accentColor: colorOf("finance"),
      sortKey: 24 * 60 + 40,
    });
  }

  // 8. Assets acquired
  for (const asset of assetRows) {
    const d = toDateOnly(asset.purchaseDate);
    if (!d || !inGrid(d)) continue;
    events.push({
      id: `asset-${asset.id}`,
      date: d,
      time: null,
      category: "assets",
      title: `购入：${asset.name}`,
      subtitle: `¥${formatYuanFromCents(asset.purchasePriceCents)}${asset.brand ? ` · ${asset.brand}` : ""}`,
      badge: asset.category,
      href: "/assets",
      accentColor: colorOf("assets"),
      sortKey: 24 * 60 + 50,
    });
  }

  // 9. Health (body metrics + workouts)
  for (const metric of bodyMetricRows) {
    const d = toDateOnly(metric.recordedOn);
    if (!d || !inGrid(d)) continue;
    const parts: string[] = [];
    if (metric.weightKg) parts.push(`体重 ${metric.weightKg}kg`);
    if (metric.bodyFatPct) parts.push(`体脂 ${metric.bodyFatPct}%`);
    if (metric.sleepHours) parts.push(`睡眠 ${metric.sleepHours}h`);
    if (metric.steps) parts.push(`${metric.steps} 步`);
    if (metric.restingHr) parts.push(`静息心率 ${metric.restingHr}`);
    events.push({
      id: `metric-${metric.id}`,
      date: d,
      time: null,
      category: "health",
      title: parts[0] ? `身体记录：${parts.slice(0, 2).join(" / ")}` : "身体指标记录",
      subtitle: parts.slice(2).join(" · ") || metric.note || "每日健康指标打卡",
      badge: "身体指标",
      href: "/health",
      accentColor: colorOf("health"),
      sortKey: 24 * 60 + 60,
    });
  }

  for (const w of workoutRows) {
    const d = toDateOnly(w.workoutDate);
    if (!d || !inGrid(d)) continue;
    events.push({
      id: `workout-${w.id}`,
      date: d,
      time: null,
      category: "health",
      title: w.title,
      subtitle: `${w.durationMin} 分钟${w.calories ? ` · ${w.calories} kcal` : ""}`,
      badge: "训练日志",
      href: "/health",
      accentColor: colorOf("health"),
      sortKey: 24 * 60 + 61,
    });
  }

  // 10. Focus sessions & shop redemptions
  for (const fs of focusRows) {
    const dt = formatInTz(fs.startedAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    events.push({
      id: `focus-${fs.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "focus",
      title: fs.title,
      subtitle:
        fs.status === "completed"
          ? `完成专注 ${fs.durationMin} 分钟 · 获得 ${fs.coinsEarned} 金币`
          : `中断专注 ${fs.durationMin} 分钟 · 获得 ${fs.coinsEarned} 金币`,
      badge: fs.status === "completed" ? "专注完成" : "专注中断",
      href: "/focus",
      accentColor: colorOf("focus"),
      sortKey: dt.sortKey,
    });
  }

  for (const ledger of redeemLedgerRows) {
    const dt = formatInTz(ledger.createdAt);
    if (!dt || !inGrid(dt.ymd)) continue;
    events.push({
      id: `redeem-${ledger.id}`,
      date: dt.ymd,
      time: dt.hm,
      category: "focus",
      title: ledger.reason,
      subtitle: `消耗 ${Math.abs(ledger.delta)} 金币兑换奖励`,
      badge: "金币兑换",
      href: "/focus",
      accentColor: colorOf("focus"),
      sortKey: dt.sortKey,
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.sortKey - b.sortKey);

  // Month statistics strictly count events falling inside the target `YYYY-MM` month.
  const countsByCategory = Object.fromEntries(
    LIFE_CALENDAR_CATEGORIES.map((c) => [c.key, 0]),
  ) as Record<LifeCalendarCategory, number>;
  const activeDays = new Set<string>();
  let totalEvents = 0;

  for (const ev of events) {
    if (!ev.date.startsWith(`${month}-`)) continue;
    countsByCategory[ev.category] += 1;
    activeDays.add(ev.date);
    totalEvents += 1;
  }

    return {
      month,
      todayYmd,
      gridStart,
      gridEnd,
      events,
      countsByCategory,
      activeDaysCount: activeDays.size,
      totalEvents,
    };
  };

  if (!dbOverride) {
    return getOrLoadPageSnapshot(db, `life-calendar:${month}:${todayYmd}`, 30_000, load, true);
  }
  return load();
}
