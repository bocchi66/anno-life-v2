import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import {
  DEFAULT_LIFE_CALENDAR_PREFS,
  normalizeLifeCalendarPrefs,
  parseLifeCalendarPrefs,
} from "./life-calendar-prefs";
import { getLifeCalendarPrefs, saveLifeCalendarPrefs } from "./settings";

describe("life-calendar-prefs pure helpers", () => {
  it("normalizes partial/invalid prefs and clamps bounds", () => {
    expect(parseLifeCalendarPrefs("")).toEqual(DEFAULT_LIFE_CALENDAR_PREFS);
    expect(parseLifeCalendarPrefs("not-json")).toEqual(DEFAULT_LIFE_CALENDAR_PREFS);

    expect(
      normalizeLifeCalendarPrefs({
        showEventBadges: false,
        defaultExpandAll: true,
        cellMinHeight: 999,
        widthPercent: 10,
        stylePreset: "weekend_tint",
        barFontSize: 99,
        weekStart: "sunday",
      }),
    ).toEqual({
      showEventBadges: false,
      defaultExpandAll: true,
      cellMinHeight: 260,
      widthPercent: 60,
      stylePreset: "weekend_tint",
      barFontSize: 18,
      weekStart: "sunday",
    });

    expect(
      normalizeLifeCalendarPrefs({
        stylePreset: "invalid",
        weekStart: "friday",
        cellMinHeight: "bad",
      }),
    ).toEqual(DEFAULT_LIFE_CALENDAR_PREFS);
  });
});

describe("life-calendar-prefs database persistence", () => {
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

  it("loads defaults and persists partial updates independently in settings", async () => {
    const initial = await getLifeCalendarPrefs(db);
    expect(initial).toEqual(DEFAULT_LIFE_CALENDAR_PREFS);

    const updated = await saveLifeCalendarPrefs(
      {
        showEventBadges: false,
        defaultExpandAll: true,
        cellMinHeight: 224,
        widthPercent: 94,
        stylePreset: "notion",
        barFontSize: 15,
        weekStart: "sunday",
      },
      db,
    );

    expect(updated).toEqual({
      showEventBadges: false,
      defaultExpandAll: true,
      cellMinHeight: 224,
      widthPercent: 94,
      stylePreset: "notion",
      barFontSize: 15,
      weekStart: "sunday",
    });

    const reloaded = await getLifeCalendarPrefs(db);
    expect(reloaded).toEqual(updated);
  });
});
