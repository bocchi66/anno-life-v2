import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { monthGridDays, startOfWeek } from "@/features/tasks/types";
import { getTaskCalendarPrefs, saveTaskCalendarPrefs } from "./settings";
import {
  DEFAULT_TASK_CALENDAR_PREFS,
  deriveCalendarMetrics,
  normalizeTaskCalendarPrefs,
  parseTaskCalendarPrefs,
} from "./task-calendar-prefs";

describe("task-calendar-prefs pure helpers", () => {
  it("normalizes partial/invalid prefs and clamps bounds", () => {
    expect(parseTaskCalendarPrefs("")).toEqual(DEFAULT_TASK_CALENDAR_PREFS);
    expect(parseTaskCalendarPrefs("bad-json")).toEqual(DEFAULT_TASK_CALENDAR_PREFS);

    expect(
      normalizeTaskCalendarPrefs({
        showTaskTags: false,
        defaultExpandAll: true,
        cellMinHeight: 999,
        widthPercent: 12,
        stylePreset: "notion",
        barFontSize: 99,
        colorBy: "invalid",
        weekStart: "sunday",
      }),
    ).toEqual({
      showTaskTags: false,
      defaultExpandAll: true,
      cellMinHeight: 260,
      widthPercent: 60,
      stylePreset: "notion",
      barFontSize: 18,
      colorBy: "priority",
      weekStart: "sunday",
    });

    // Legacy barStyle field should be ignored cleanly and fall back to default barFontSize
    expect(
      normalizeTaskCalendarPrefs({
        barStyle: "left_accent",
        barFontSize: "not-a-number",
      }),
    ).toEqual(DEFAULT_TASK_CALENDAR_PREFS);
  });

  it("derives compact/standard/loose calendar layout metrics and expands bars for large fonts", () => {
    expect(deriveCalendarMetrics(120)).toEqual({
      barHeight: 26,
      barRowGap: 4,
      lanePitch: 30,
      maxMonthLanes: 3,
      hourRowHeight: 48,
    });
    expect(deriveCalendarMetrics(168)).toEqual({
      barHeight: 30,
      barRowGap: 6,
      lanePitch: 36,
      maxMonthLanes: 4,
      hourRowHeight: 67,
    });
    expect(deriveCalendarMetrics(224)).toEqual({
      barHeight: 34,
      barRowGap: 6,
      lanePitch: 40,
      maxMonthLanes: 5,
      hourRowHeight: 90,
    });
    expect(deriveCalendarMetrics(120, 17)).toEqual({
      barHeight: 32,
      barRowGap: 4,
      lanePitch: 36,
      maxMonthLanes: 3,
      hourRowHeight: 48,
    });
  });

  it("computes monday and sunday week starts accurately", () => {
    // 2026-12-29 is a Tuesday
    expect(startOfWeek("2026-12-29", "monday")).toBe("2026-12-28");
    expect(startOfWeek("2026-12-29", "sunday")).toBe("2026-12-27");

    // 2026-12-01 is a Tuesday -> Monday-start grid starts 2026-11-30; Sunday-start grid starts 2026-11-29
    const monGrid = monthGridDays(2026, 11, "monday");
    const sunGrid = monthGridDays(2026, 11, "sunday");
    expect(monGrid).toHaveLength(42);
    expect(sunGrid).toHaveLength(42);
    expect(monGrid[0]?.ymd).toBe("2026-11-30");
    expect(sunGrid[0]?.ymd).toBe("2026-11-29");
  });
});

describe("task-calendar-prefs database persistence", () => {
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

  it("loads defaults and persists partial updates in settings", async () => {
    const initial = await getTaskCalendarPrefs(db);
    expect(initial).toEqual(DEFAULT_TASK_CALENDAR_PREFS);

    const updated = await saveTaskCalendarPrefs(
      {
        showTaskTags: false,
        defaultExpandAll: true,
        cellMinHeight: 220,
        widthPercent: 88,
        stylePreset: "weekend_tint",
        barFontSize: 16,
        colorBy: "category",
        weekStart: "sunday",
      },
      db,
    );

    expect(updated).toEqual({
      showTaskTags: false,
      defaultExpandAll: true,
      cellMinHeight: 220,
      widthPercent: 88,
      stylePreset: "weekend_tint",
      barFontSize: 16,
      colorBy: "category",
      weekStart: "sunday",
    });

    const reloaded = await getTaskCalendarPrefs(db);
    expect(reloaded).toEqual(updated);
  });
});
