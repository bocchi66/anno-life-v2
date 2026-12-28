import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { todayISO } from "@/lib/utils";
import {
  addDaysYmdUtc,
  computeDailyHabitStreaks,
  computeMonthlyHabitStreaks,
  computeWeeklyHabitStreaks,
  deleteHabitCheckIn,
  getHabitOverviewStats,
  listHabitsWithProgress,
  upsertHabitCheckIn,
} from "./habits";

describe("habit streak calculations", () => {
  it("computes daily streaks with yesterday grace period and longest historical streak", () => {
    // Completed today and past 2 days -> current 3
    expect(
      computeDailyHabitStreaks(["2026-12-24", "2026-12-25", "2026-12-26"], "2026-12-26"),
    ).toEqual({ currentStreak: 3, longestStreak: 3 });

    // Not completed today yet, completed yesterday -> grace keeps streak alive
    expect(
      computeDailyHabitStreaks(
        ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-24", "2026-12-25"],
        "2026-12-26",
      ),
    ).toEqual({ currentStreak: 2, longestStreak: 4 });

    // Gap before yesterday -> current resets to 0
    expect(computeDailyHabitStreaks(["2026-12-22", "2026-12-23"], "2026-12-26")).toEqual({
      currentStreak: 0,
      longestStreak: 2,
    });
  });

  it("computes weekly habit streaks across consecutive ISO weeks", () => {
    // Target: 3 times per week.
    // Week 2026-12-14 (Mon): 2 + 1 = 3 -> met
    // Week 2026-12-21 (Mon, contains 2026-12-26): 1 + 2 = 3 -> met
    const counts = new Map<string, number>([
      ["2026-12-15", 2],
      ["2026-12-18", 1],
      ["2026-12-22", 1],
      ["2026-12-26", 2],
    ]);

    expect(computeWeeklyHabitStreaks(counts, 3, "2026-12-26")).toEqual({
      currentStreak: 2,
      longestStreak: 2,
    });
  });

  it("computes monthly habit streaks across year boundaries with 1-month grace", () => {
    // Target: 2 times per month.
    // 2025-12: 1 + 1 = 2 (met), 2026-01: 2 (met), 2026-02: 1 (missed), 2026-04: 2 (met)
    const counts = new Map<string, number>([
      ["2025-12-05", 1],
      ["2025-12-20", 1],
      ["2026-01-12", 2],
      ["2026-02-08", 1],
      ["2026-04-15", 2],
    ]);

    // Evaluating in 2026-05 -> 2026-04 grace keeps currentStreak = 1, longest = 2
    expect(computeMonthlyHabitStreaks(counts, 2, "2026-05-03")).toEqual({
      currentStreak: 1,
      longestStreak: 2,
    });

    // Evaluating in 2026-06 -> gap since 2026-04 resets currentStreak to 0
    expect(computeMonthlyHabitStreaks(counts, 2, "2026-06-01")).toEqual({
      currentStreak: 0,
      longestStreak: 2,
    });
  });
});

describe("habits database integration", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  it("supports check-in upsert (set & increment), undo, 84-day heatmap, and overview stats", async () => {
    const today = todayISO();
    const yesterday = addDaysYmdUtc(today, -1);

    const [water] = await db
      .insert(schema.habits)
      .values({
        title: "每日喝水 4 杯",
        frequencyType: "daily",
        targetPerPeriod: 4,
        unit: "杯",
      })
      .returning();

    const [workout] = await db
      .insert(schema.habits)
      .values({
        title: "每周训练 2 次",
        frequencyType: "weekly",
        targetPerPeriod: 2,
        unit: "次",
      })
      .returning();

    // Incremental check-in for water (2 + 2 = 4 -> meets daily target)
    await upsertHabitCheckIn(water.id, { logDate: today, count: 2, mode: "increment" }, db);
    const waterAfter = await upsertHabitCheckIn(
      water.id,
      { logDate: today, count: 2, mode: "increment" },
      db,
    );
    expect(waterAfter?.habit.todayCount).toBe(4);
    expect(waterAfter?.habit.todayDone).toBe(true);
    expect(waterAfter?.habit.currentStreak).toBe(1);
    expect(waterAfter?.habit.recentLogs).toHaveLength(84);

    // Log yesterday for water as well -> streak becomes 2
    const waterStreak2 = await upsertHabitCheckIn(
      water.id,
      { logDate: yesterday, count: 4, mode: "set" },
      db,
    );
    expect(waterStreak2?.habit.currentStreak).toBe(2);

    // Log workout once today -> todayDone true, weekDone false (1/2)
    const workoutRes = await upsertHabitCheckIn(
      workout.id,
      { logDate: today, count: 1, mode: "set" },
      db,
    );
    expect(workoutRes?.habit.weekCount).toBe(1);
    expect(workoutRes?.habit.weekDone).toBe(false);

    // Overview stats
    const stats = await getHabitOverviewStats(today, db);
    expect(stats.activeHabits).toBe(2);
    expect(stats.todayDoneCount).toBe(2);
    expect(stats.bestStreak).toBe(2);
    expect(stats.heatmap).toHaveLength(84);

    // Undo today's check-in on water
    const undone = await deleteHabitCheckIn(water.id, today, db);
    expect(undone?.deleted).toBe(true);
    expect(undone?.habit.todayCount).toBe(0);
    expect(undone?.habit.todayDone).toBe(false);
    // Yesterday still done -> grace keeps currentStreak = 1
    expect(undone?.habit.currentStreak).toBe(1);

    const activeList = await listHabitsWithProgress({ todayYmd: today }, db);
    expect(activeList).toHaveLength(2);

    // Monthly habit tracking: monthCount, monthDone, completionRate30d, streak, undo
    const [bookClub] = await db
      .insert(schema.habits)
      .values({
        title: "每月读完 2 本书",
        frequencyType: "monthly",
        targetPerPeriod: 2,
        unit: "本",
      })
      .returning();

    const firstMonthCheckIn = await upsertHabitCheckIn(
      bookClub.id,
      { logDate: today, count: 1, mode: "increment" },
      db,
    );
    expect(firstMonthCheckIn?.habit.monthCount).toBe(1);
    expect(firstMonthCheckIn?.habit.monthDone).toBe(false);
    expect(firstMonthCheckIn?.habit.completionRate30d).toBe(50);

    const secondMonthCheckIn = await upsertHabitCheckIn(
      bookClub.id,
      { logDate: today, count: 1, mode: "increment" },
      db,
    );
    expect(secondMonthCheckIn?.habit.monthCount).toBe(2);
    expect(secondMonthCheckIn?.habit.monthDone).toBe(true);
    expect(secondMonthCheckIn?.habit.currentStreak).toBe(1);
    expect(secondMonthCheckIn?.habit.completionRate30d).toBe(100);

    const undoneMonthly = await deleteHabitCheckIn(bookClub.id, today, db);
    expect(undoneMonthly?.habit.monthCount).toBe(0);
    expect(undoneMonthly?.habit.monthDone).toBe(false);
    expect(undoneMonthly?.habit.currentStreak).toBe(0);
  });
});
