import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";

describe("M3 workbench schema & migration", () => {
  let client: PGlite;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates all 9 M3 tables via migrations", async () => {
    const res = await client.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'finance_transactions',
          'finance_budgets',
          'assets',
          'body_metrics',
          'exercise_library',
          'workout_logs',
          'focus_sessions',
          'shop_rewards',
          'coin_ledger'
        )
      ORDER BY table_name
    `);

    expect(res.rows.map((r) => r.table_name)).toEqual([
      "assets",
      "body_metrics",
      "coin_ledger",
      "exercise_library",
      "finance_budgets",
      "finance_transactions",
      "focus_sessions",
      "shop_rewards",
      "workout_logs",
    ]);
  });

  it("supports finance unique import_hash & budget constraints, assets, and health tables", async () => {
    // Multiple NULL import_hash rows allowed, duplicate non-null rejected
    await db.insert(schema.financeTransactions).values([
      { txType: "expense", amountCents: 3250, category: "餐饮", occurredOn: "2026-12-26" },
      { txType: "income", amountCents: 120000, category: "工资", occurredOn: "2026-12-26" },
    ]);
    await db.insert(schema.financeTransactions).values({
      txType: "expense",
      amountCents: 5000,
      category: "交通",
      occurredOn: "2026-12-26",
      source: "wechat_csv",
      importHash: "hash_wx_001",
    });
    await expect(
      db.insert(schema.financeTransactions).values({
        txType: "expense",
        amountCents: 5000,
        category: "交通",
        occurredOn: "2026-12-26",
        source: "wechat_csv",
        importHash: "hash_wx_001",
      }),
    ).rejects.toThrow();

    await db.insert(schema.financeBudgets).values({
      periodKey: "2026-12",
      category: "餐饮",
      limitCents: 200000,
    });
    await expect(
      db.insert(schema.financeBudgets).values({
        periodKey: "2026-12",
        category: "餐饮",
        limitCents: 250000,
      }),
    ).rejects.toThrow();

    const [asset] = await db
      .insert(schema.assets)
      .values({
        name: "MacBook Pro 14",
        kind: "long_term",
        status: "in_use",
        purchasePriceCents: 1299900,
        purchaseDate: "2025-01-10",
      })
      .returning();
    expect(asset.kind).toBe("long_term");

    await db.insert(schema.bodyMetrics).values({
      recordedOn: "2026-12-26",
      weightKg: "68.50",
      sleepHours: "7.5",
      steps: 8500,
    });
    await expect(
      db.insert(schema.bodyMetrics).values({
        recordedOn: "2026-12-26",
        weightKg: "68.20",
      }),
    ).rejects.toThrow();

    const [exercise] = await db
      .insert(schema.exerciseLibrary)
      .values({ name: "杠铃深蹲", category: "力量", muscleGroup: "下肢" })
      .returning();

    const [workout] = await db
      .insert(schema.workoutLogs)
      .values({
        workoutDate: "2026-12-26",
        title: "下肢力量训练",
        durationMin: 45,
        exercises: [{ exerciseId: exercise.id, name: exercise.name, sets: 4, reps: 8, weightKg: 80 }],
      })
      .returning();
    expect(workout.exercises).toHaveLength(1);
  });

  it("supports focus_sessions with SET NULL on task/project delete, rewards, and coin_ledger", async () => {
    const [project] = await db
      .insert(schema.projects)
      .values({ title: "M3 专注测试项目" })
      .returning();
    const [task] = await db
      .insert(schema.tasks)
      .values({ title: "M3 专注任务", projectId: project.id })
      .returning();

    const now = new Date();
    const [session] = await db
      .insert(schema.focusSessions)
      .values({
        title: "深度工作 25m",
        taskId: task.id,
        projectId: project.id,
        plannedMin: 25,
        durationMin: 25,
        status: "completed",
        coinsEarned: 25,
        startedAt: new Date(now.getTime() - 25 * 60_000),
        endedAt: now,
      })
      .returning();

    await db.delete(schema.tasks).where(eq(schema.tasks.id, task.id));
    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));

    const [afterDelete] = await db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.id, session.id));
    expect(afterDelete?.taskId).toBeNull();
    expect(afterDelete?.projectId).toBeNull();

    const [reward] = await db
      .insert(schema.shopRewards)
      .values({ title: "游戏时光 1 小时", costCoins: 50 })
      .returning();

    const [ledger] = await db
      .insert(schema.coinLedger)
      .values({
        delta: 25,
        reason: "完成专注 25 分钟",
        sourceType: "focus",
        sourceId: session.id,
      })
      .returning();
    expect(reward.costCoins).toBe(50);
    expect(ledger.delta).toBe(25);
  });

  it("executes 0008_workbench_m3.sql idempotently on an already migrated DB", async () => {
    const sqlText = fs.readFileSync(
      path.join(process.cwd(), "drizzle", "0008_workbench_m3.sql"),
      "utf8",
    );
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await expect(client.exec(stmt)).resolves.toBeDefined();
    }
  });
});
