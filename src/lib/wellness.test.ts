import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  computeWellnessSummary,
  createExercise,
  createWorkoutLog,
  deleteExercise,
  deleteWorkoutLog,
  getWellnessOverview,
  listExercises,
  seedDefaultExercises,
  updateWorkoutLog,
  upsertBodyMetric,
  type NormalizedBodyMetric,
} from "./wellness";

describe("computeWellnessSummary", () => {
  it("computes weight delta, 7-day averages, and monthly workout totals", () => {
    const metrics: NormalizedBodyMetric[] = [
      {
        id: "m1",
        recordedOn: "2026-12-26",
        weightKg: 68.4,
        bodyFatPct: 18.2,
        sleepHours: 7.5,
        restingHr: 58,
        steps: 9000,
        waterMl: 2100,
        note: null,
        createdAt: "2026-12-26T00:00:00.000Z",
        updatedAt: "2026-12-26T00:00:00.000Z",
      },
      {
        id: "m2",
        recordedOn: "2026-12-22",
        weightKg: 69.0,
        bodyFatPct: 18.5,
        sleepHours: 6.5,
        restingHr: 60,
        steps: 7000,
        waterMl: 1800,
        note: null,
        createdAt: "2026-12-22T00:00:00.000Z",
        updatedAt: "2026-12-22T00:00:00.000Z",
      },
      {
        id: "m3",
        recordedOn: "2026-12-10",
        weightKg: 70.0,
        bodyFatPct: null,
        sleepHours: 9.0,
        restingHr: null,
        steps: 3000,
        waterMl: null,
        note: null,
        createdAt: "2026-12-10T00:00:00.000Z",
        updatedAt: "2026-12-10T00:00:00.000Z",
      },
    ];

    const workouts: schema.WorkoutLog[] = [
      {
        id: "w1",
        workoutDate: "2026-12-26",
        title: "下肢力量",
        durationMin: 50,
        calories: 380,
        exercises: [],
        note: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "w2",
        workoutDate: "2026-11-30",
        title: "上月训练",
        durationMin: 40,
        calories: 300,
        exercises: [],
        note: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const summary = computeWellnessSummary(metrics, workouts, 12, "2026-12-26");
    expect(summary.latestWeightKg).toBe(68.4);
    expect(summary.weightDeltaKg).toBe(-0.6);
    expect(summary.latestBodyFatPct).toBe(18.2);
    expect(summary.avgSleep7d).toBe(7); // (7.5 + 6.5) / 2
    expect(summary.avgSteps7d).toBe(8000); // (9000 + 7000) / 2
    expect(summary.todayMetric?.id).toBe("m1");
    expect(summary.workoutsThisMonth).toBe(1);
    expect(summary.workoutMinutesThisMonth).toBe(50);
    expect(summary.workoutCaloriesThisMonth).toBe(380);
    expect(summary.exerciseCount).toBe(12);
  });
});

describe("wellness database integration", () => {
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

  it("upserts daily body metrics preserving omitted fields and allowing explicit null clear", async () => {
    const first = await upsertBodyMetric(
      {
        recordedOn: "2026-12-26",
        weightKg: 68.5,
        sleepHours: 7.5,
        steps: 8800,
      },
      db,
    );
    expect(first.weightKg).toBe(68.5);
    expect(first.sleepHours).toBe(7.5);
    expect(first.steps).toBe(8800);

    // Partial update on same date preserves sleepHours, updates steps, clears weightKg
    const updated = await upsertBodyMetric(
      {
        recordedOn: "2026-12-26",
        weightKg: null,
        steps: 10200,
      },
      db,
    );
    expect(updated.id).toBe(first.id);
    expect(updated.weightKg).toBeNull();
    expect(updated.sleepHours).toBe(7.5);
    expect(updated.steps).toBe(10200);
  });

  it("seeds preset exercises idempotently and handles exercise + workout CRUD", async () => {
    const seed1 = await seedDefaultExercises(db);
    expect(seed1.inserted).toBe(12);
    expect(seed1.total).toBe(12);

    const seed2 = await seedDefaultExercises(db);
    expect(seed2.inserted).toBe(0);
    expect(seed2.total).toBe(12);

    const custom = await createExercise(
      {
        name: "壶铃摇摆",
        category: "力量",
        muscleGroup: "臀腿核心",
        defaultUnit: "次",
        note: "髋部铰链发力",
      },
      db,
    );
    expect((await listExercises(db)).length).toBe(13);

    const createdLog = await createWorkoutLog(
      {
        workoutDate: "2026-12-26",
        title: "全身循环",
        durationMin: 45,
        calories: 350,
        exercises: [
          {
            exerciseId: custom.id,
            name: custom.name,
            sets: 4,
            reps: 15,
            weightKg: 16,
          },
        ],
      },
      db,
    );
    expect(createdLog.exercises).toHaveLength(1);
    expect(createdLog.exercises[0]?.name).toBe("壶铃摇摆");

    const updatedLog = await updateWorkoutLog(
      createdLog.id,
      { durationMin: 55, calories: 420 },
      db,
    );
    expect(updatedLog?.durationMin).toBe(55);
    expect(updatedLog?.calories).toBe(420);

    const overview = await getWellnessOverview(30, "2026-12-26", db);
    expect(overview.summary.workoutsThisMonth).toBe(1);
    expect(overview.summary.workoutMinutesThisMonth).toBe(55);
    expect(overview.summary.exerciseCount).toBe(13);

    expect(await deleteWorkoutLog(createdLog.id, db)).toBe(true);
    expect(await deleteExercise(custom.id, db)).toBe(true);
  });
});
