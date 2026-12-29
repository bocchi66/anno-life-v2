import { z } from "zod";
import { handleRouteError, ok, readJson } from "@/lib/api";
import {
  CALENDAR_MAX_BAR_FONT_SIZE,
  CALENDAR_MAX_CELL_HEIGHT,
  CALENDAR_MAX_WIDTH_PERCENT,
  CALENDAR_MIN_BAR_FONT_SIZE,
  CALENDAR_MIN_CELL_HEIGHT,
  CALENDAR_MIN_WIDTH_PERCENT,
} from "@/lib/life-calendar-prefs";
import { rejectRevokedSession } from "@/lib/session";
import { getLifeCalendarPrefs, saveLifeCalendarPrefs } from "@/lib/settings";

const lifeCalendarPrefsPatchSchema = z.object({
  showEventBadges: z.boolean().optional(),
  defaultExpandAll: z.boolean().optional(),
  cellMinHeight: z
    .number()
    .int()
    .min(CALENDAR_MIN_CELL_HEIGHT)
    .max(CALENDAR_MAX_CELL_HEIGHT)
    .optional(),
  widthPercent: z
    .number()
    .int()
    .min(CALENDAR_MIN_WIDTH_PERCENT)
    .max(CALENDAR_MAX_WIDTH_PERCENT)
    .optional(),
  stylePreset: z.enum(["classic", "notion", "weekend_tint"]).optional(),
  barFontSize: z
    .number()
    .int()
    .min(CALENDAR_MIN_BAR_FONT_SIZE)
    .max(CALENDAR_MAX_BAR_FONT_SIZE)
    .optional(),
  weekStart: z.enum(["monday", "sunday"]).optional(),
});

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const prefs = await getLifeCalendarPrefs();
    return ok(prefs);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<unknown>(request);
    const parsed = lifeCalendarPrefsPatchSchema.parse(body);
    const saved = await saveLifeCalendarPrefs(parsed);
    return ok(saved);
  } catch (error) {
    return handleRouteError(error);
  }
}
