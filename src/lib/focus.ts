import { and, desc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { getDb, schema, type DB } from "@/db";

export const COIN_LEDGER_ADVISORY_LOCK_KEY = 90210;
import type {
  CoinLedgerEntry,
  FocusSession,
  FocusSessionStatus,
  ShopReward,
} from "@/db/schema";
import {
  calculateFocusCoinsWithConfig,
  DEFAULT_FOCUS_COIN_CONFIG,
  type FocusCoinConfig,
} from "@/lib/focus-config";
import { getFocusCoinConfig } from "@/lib/settings";
import { toDateOnly, todayISO } from "@/lib/utils";
import type {
  coinAdjustSchema,
  focusSessionCreateSchema,
  shopRewardCreateSchema,
  shopRewardUpdateSchema,
} from "@/lib/validation";

export class FocusServiceError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface FocusSessionWithLinks extends FocusSession {
  taskTitle: string | null;
  projectTitle: string | null;
}

export interface FocusSummary {
  coinBalance: number;
  todayFocusMinutes: number;
  todaySessionsCount: number;
  weekFocusMinutes: number;
  totalFocusMinutes: number;
  totalCompletedSessions: number;
  totalCoinsEarnedFromFocus: number;
  totalCoinsSpent: number;
}

export interface FocusTaskOption {
  id: string;
  title: string;
  status: string;
}

export interface FocusProjectOption {
  id: string;
  title: string;
  status: string;
}

export function calculateFocusCoins(
  durationMin: number,
  status: FocusSessionStatus,
  config: FocusCoinConfig = DEFAULT_FOCUS_COIN_CONFIG,
): number {
  return calculateFocusCoinsWithConfig(durationMin, status, config);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return todayISO();
  const ms =
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) +
    deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export async function getCoinBalance(dbOverride?: DB): Promise<number> {
  const db = dbOverride ?? (await getDb());
  const [row] = await db
    .select({
      balance: sql<number>`coalesce(sum(${schema.coinLedger.delta}), 0)::int`,
    })
    .from(schema.coinLedger);
  return Number(row?.balance ?? 0);
}

export async function listFocusSessions(
  limit = 50,
  dbOverride?: DB,
): Promise<FocusSessionWithLinks[]> {
  const db = dbOverride ?? (await getDb());
  const clampedLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await db
    .select()
    .from(schema.focusSessions)
    .orderBy(desc(schema.focusSessions.startedAt), desc(schema.focusSessions.createdAt))
    .limit(clampedLimit);

  const taskIds = Array.from(
    new Set(rows.map((r) => r.taskId).filter((v): v is string => Boolean(v))),
  );
  const projectIds = Array.from(
    new Set(rows.map((r) => r.projectId).filter((v): v is string => Boolean(v))),
  );

  const [taskRows, projectRows] = await Promise.all([
    taskIds.length > 0
      ? db
          .select({ id: schema.tasks.id, title: schema.tasks.title })
          .from(schema.tasks)
          .where(inArray(schema.tasks.id, taskIds))
      : Promise.resolve([]),
    projectIds.length > 0
      ? db
          .select({ id: schema.projects.id, title: schema.projects.title })
          .from(schema.projects)
          .where(inArray(schema.projects.id, projectIds))
      : Promise.resolve([]),
  ]);

  const taskMap = new Map(taskRows.map((t) => [t.id, t.title]));
  const projectMap = new Map(projectRows.map((p) => [p.id, p.title]));

  return rows.map((row) => ({
    ...row,
    taskTitle: row.taskId ? (taskMap.get(row.taskId) ?? null) : null,
    projectTitle: row.projectId ? (projectMap.get(row.projectId) ?? null) : null,
  }));
}

export async function recordFocusSession(
  input: z.infer<typeof focusSessionCreateSchema>,
  dbOverride?: DB,
): Promise<{
  session: FocusSession;
  coinsEarned: number;
  coinBalance: number;
}> {
  const db = dbOverride ?? (await getDb());
  const startedAt = new Date(input.startedAt);
  const endedAt = new Date(input.endedAt);
  if (endedAt.getTime() < startedAt.getTime()) {
    throw new FocusServiceError("VALIDATION_ERROR", "结束时间不能早于开始时间", 400);
  }

  const coinConfig = await getFocusCoinConfig(db);
  const coinsEarned = calculateFocusCoins(input.durationMin, input.status, coinConfig);

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${COIN_LEDGER_ADVISORY_LOCK_KEY})`);
    const [session] = await tx
      .insert(schema.focusSessions)
      .values({
        title: input.title,
        taskId: input.taskId ?? null,
        projectId: input.projectId ?? null,
        plannedMin: input.plannedMin,
        durationMin: input.durationMin,
        status: input.status,
        coinsEarned,
        startedAt,
        endedAt,
        note: input.note ?? null,
      })
      .returning();

    if (coinsEarned > 0) {
      const prefix = input.status === "completed" ? "完成专注" : "中途结算专注";
      await tx.insert(schema.coinLedger).values({
        delta: coinsEarned,
        reason: `${prefix}「${input.title}」(${input.durationMin} 分钟)`,
        sourceType: "focus",
        sourceId: session.id,
      });
    }

    const [balRow] = await tx
      .select({
        balance: sql<number>`coalesce(sum(${schema.coinLedger.delta}), 0)::int`,
      })
      .from(schema.coinLedger);

    return {
      session,
      coinsEarned,
      coinBalance: Number(balRow?.balance ?? 0),
    };
  });
}

export async function listCoinLedger(
  limit = 60,
  dbOverride?: DB,
): Promise<CoinLedgerEntry[]> {
  const db = dbOverride ?? (await getDb());
  const clampedLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return db
    .select()
    .from(schema.coinLedger)
    .orderBy(desc(schema.coinLedger.createdAt))
    .limit(clampedLimit);
}

export async function adjustCoins(
  input: z.infer<typeof coinAdjustSchema> & {
    sourceType?: string;
    sourceId?: string | null;
  },
  dbOverride?: DB,
): Promise<{ entry: CoinLedgerEntry; coinBalance: number }> {
  const db = dbOverride ?? (await getDb());
  const [entry] = await db
    .insert(schema.coinLedger)
    .values({
      delta: input.delta,
      reason: input.reason,
      sourceType: input.sourceType ?? "manual",
      sourceId: input.sourceId ?? null,
    })
    .returning();

  const coinBalance = await getCoinBalance(db);
  return { entry, coinBalance };
}

export async function listShopRewards(
  includeArchived = false,
  dbOverride?: DB,
): Promise<ShopReward[]> {
  const db = dbOverride ?? (await getDb());
  return db
    .select()
    .from(schema.shopRewards)
    .where(includeArchived ? undefined : eq(schema.shopRewards.archived, false))
    .orderBy(schema.shopRewards.archived, schema.shopRewards.costCoins, desc(schema.shopRewards.createdAt));
}

export async function createShopReward(
  input: z.infer<typeof shopRewardCreateSchema>,
  dbOverride?: DB,
): Promise<ShopReward> {
  const db = dbOverride ?? (await getDb());
  const [created] = await db
    .insert(schema.shopRewards)
    .values({
      title: input.title,
      description: input.description ?? null,
      costCoins: input.costCoins,
      stock: input.stock ?? null,
    })
    .returning();
  return created;
}

export async function updateShopReward(
  id: string,
  input: z.infer<typeof shopRewardUpdateSchema>,
  dbOverride?: DB,
): Promise<ShopReward | null> {
  const db = dbOverride ?? (await getDb());
  const [updated] = await db
    .update(schema.shopRewards)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.costCoins !== undefined ? { costCoins: input.costCoins } : {}),
      ...(input.stock !== undefined ? { stock: input.stock } : {}),
      ...(input.archived !== undefined ? { archived: input.archived } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.shopRewards.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteShopReward(
  id: string,
  dbOverride?: DB,
): Promise<boolean> {
  const db = dbOverride ?? (await getDb());
  const [deleted] = await db
    .delete(schema.shopRewards)
    .where(eq(schema.shopRewards.id, id))
    .returning({ id: schema.shopRewards.id });
  return Boolean(deleted);
}

export async function redeemShopReward(
  rewardId: string,
  dbOverride?: DB,
): Promise<{
  reward: ShopReward;
  ledgerEntry: CoinLedgerEntry;
  coinBalance: number;
}> {
  const db = dbOverride ?? (await getDb());
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${COIN_LEDGER_ADVISORY_LOCK_KEY})`);
    const [reward] = await tx
      .select()
      .from(schema.shopRewards)
      .where(eq(schema.shopRewards.id, rewardId))
      .for("update")
      .limit(1);

    if (!reward) {
      throw new FocusServiceError("NOT_FOUND", "奖励商品不存在", 404);
    }
    if (reward.archived) {
      throw new FocusServiceError("REWARD_ARCHIVED", "该奖励已下架，无法兑换", 400);
    }
    if (reward.stock !== null && reward.stock <= 0) {
      throw new FocusServiceError("OUT_OF_STOCK", "该奖励库存不足", 409);
    }

    const [balRow] = await tx
      .select({
        balance: sql<number>`coalesce(sum(${schema.coinLedger.delta}), 0)::int`,
      })
      .from(schema.coinLedger);
    const balance = Number(balRow?.balance ?? 0);

    if (balance < reward.costCoins) {
      throw new FocusServiceError(
        "INSUFFICIENT_COINS",
        `金币不足：当前可用 ${balance} 金币，需要 ${reward.costCoins} 金币`,
        409,
      );
    }

    const [updatedReward] = await tx
      .update(schema.shopRewards)
      .set({
        redeemedCount: sql`${schema.shopRewards.redeemedCount} + 1`,
        stock: sql`CASE WHEN ${schema.shopRewards.stock} IS NULL THEN NULL ELSE ${schema.shopRewards.stock} - 1 END`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.shopRewards.id, reward.id),
          eq(schema.shopRewards.archived, false),
          or(isNull(schema.shopRewards.stock), gt(schema.shopRewards.stock, 0)),
        ),
      )
      .returning();

    if (!updatedReward) {
      throw new FocusServiceError("OUT_OF_STOCK", "该奖励库存不足或已下架", 409);
    }

    const [ledgerEntry] = await tx
      .insert(schema.coinLedger)
      .values({
        delta: -reward.costCoins,
        reason: `兑换奖励「${reward.title}」`,
        sourceType: "shop_redeem",
        sourceId: reward.id,
      })
      .returning();

    return {
      reward: updatedReward,
      ledgerEntry,
      coinBalance: balance - reward.costCoins,
    };
  });
}

export async function getFocusSummary(
  todayYmd = todayISO(),
  dbOverride?: DB,
): Promise<FocusSummary> {
  const db = dbOverride ?? (await getDb());
  const weekStart = shiftYmd(todayYmd, -6);
  // Pad ±1 day to guarantee timezone boundary coverage while avoiding full-table scan.
  const weekQueryFrom = new Date(Date.parse(`${weekStart}T00:00:00Z`) - 86_400_000);

  const [sessionTotalsRows, recentSessions, ledgerTotalsRows] = await Promise.all([
    db
      .select({
        totalFocusMinutes: sql<number>`coalesce(sum(${schema.focusSessions.durationMin}), 0)::bigint`,
        totalCompletedSessions: sql<number>`count(*) FILTER (WHERE ${schema.focusSessions.status} = 'completed')::int`,
        totalCoinsEarnedFromFocus: sql<number>`coalesce(sum(${schema.focusSessions.coinsEarned}), 0)::bigint`,
      })
      .from(schema.focusSessions),
    db
      .select({
        startedAt: schema.focusSessions.startedAt,
        durationMin: schema.focusSessions.durationMin,
      })
      .from(schema.focusSessions)
      .where(gte(schema.focusSessions.startedAt, weekQueryFrom)),
    db
      .select({
        coinBalance: sql<number>`coalesce(sum(${schema.coinLedger.delta}), 0)::bigint`,
        totalCoinsSpent: sql<number>`coalesce(sum(CASE WHEN ${schema.coinLedger.delta} < 0 THEN -${schema.coinLedger.delta} ELSE 0 END), 0)::bigint`,
      })
      .from(schema.coinLedger),
  ]);

  let todayFocusMinutes = 0;
  let todaySessionsCount = 0;
  let weekFocusMinutes = 0;

  for (const s of recentSessions) {
    const day = toDateOnly(s.startedAt);
    if (day === todayYmd) {
      todayFocusMinutes += s.durationMin;
      todaySessionsCount += 1;
    }
    if (day >= weekStart && day <= todayYmd) {
      weekFocusMinutes += s.durationMin;
    }
  }

  const sTot = sessionTotalsRows[0];
  const lTot = ledgerTotalsRows[0];

  return {
    coinBalance: Number(lTot?.coinBalance ?? 0),
    todayFocusMinutes,
    todaySessionsCount,
    weekFocusMinutes,
    totalFocusMinutes: Number(sTot?.totalFocusMinutes ?? 0),
    totalCompletedSessions: Number(sTot?.totalCompletedSessions ?? 0),
    totalCoinsEarnedFromFocus: Number(sTot?.totalCoinsEarnedFromFocus ?? 0),
    totalCoinsSpent: Number(lTot?.totalCoinsSpent ?? 0),
  };
}

export async function getFocusOverview(
  todayYmd = todayISO(),
  dbOverride?: DB,
): Promise<{
  sessions: FocusSessionWithLinks[];
  rewards: ShopReward[];
  ledger: CoinLedgerEntry[];
  summary: FocusSummary;
  tasks: FocusTaskOption[];
  projects: FocusProjectOption[];
  config: FocusCoinConfig;
}> {
  const db = dbOverride ?? (await getDb());
  const [sessions, rewards, ledger, summary, tasks, projects, config] = await Promise.all([
    listFocusSessions(50, db),
    listShopRewards(true, db),
    listCoinLedger(60, db),
    getFocusSummary(todayYmd, db),
    db
      .select({
        id: schema.tasks.id,
        title: schema.tasks.title,
        status: schema.tasks.status,
      })
      .from(schema.tasks)
      .where(inArray(schema.tasks.status, ["todo", "in_progress"]))
      .orderBy(desc(schema.tasks.updatedAt))
      .limit(60),
    db
      .select({
        id: schema.projects.id,
        title: schema.projects.title,
        status: schema.projects.status,
      })
      .from(schema.projects)
      .where(inArray(schema.projects.status, ["planned", "active"]))
      .orderBy(desc(schema.projects.updatedAt))
      .limit(40),
    getFocusCoinConfig(db),
  ]);

  return { sessions, rewards, ledger, summary, tasks, projects, config };
}
