import {
  CALENDAR_BAR_FONT_SIZE_PRESETS,
  CALENDAR_HEIGHT_PRESETS,
  CALENDAR_MAX_BAR_FONT_SIZE,
  CALENDAR_MAX_CELL_HEIGHT,
  CALENDAR_MAX_WIDTH_PERCENT,
  CALENDAR_MIN_BAR_FONT_SIZE,
  CALENDAR_MIN_CELL_HEIGHT,
  CALENDAR_MIN_WIDTH_PERCENT,
  CALENDAR_WIDTH_PRESETS,
  deriveCalendarMetrics,
  type CalendarLayoutMetrics,
  type CalendarStylePreset,
  type CalendarWeekStart,
} from "./task-calendar-prefs";

export {
  CALENDAR_BAR_FONT_SIZE_PRESETS,
  CALENDAR_HEIGHT_PRESETS,
  CALENDAR_MAX_BAR_FONT_SIZE,
  CALENDAR_MAX_CELL_HEIGHT,
  CALENDAR_MAX_WIDTH_PERCENT,
  CALENDAR_MIN_BAR_FONT_SIZE,
  CALENDAR_MIN_CELL_HEIGHT,
  CALENDAR_MIN_WIDTH_PERCENT,
  CALENDAR_WIDTH_PRESETS,
  deriveCalendarMetrics,
  type CalendarLayoutMetrics,
  type CalendarStylePreset,
  type CalendarWeekStart,
};

export interface LifeCalendarPrefs {
  showEventBadges: boolean;
  defaultExpandAll: boolean;
  cellMinHeight: number;
  widthPercent: number;
  stylePreset: CalendarStylePreset;
  barFontSize: number;
  weekStart: CalendarWeekStart;
}

export const DEFAULT_LIFE_CALENDAR_PREFS: LifeCalendarPrefs = {
  showEventBadges: true,
  defaultExpandAll: false,
  cellMinHeight: 168,
  widthPercent: 100,
  stylePreset: "classic",
  barFontSize: 13,
  weekStart: "monday",
};

const STYLE_PRESET_SET = new Set<string>(["classic", "notion", "weekend_tint"]);
const WEEK_START_SET = new Set<string>(["monday", "sunday"]);

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeLifeCalendarPrefs(raw: unknown): LifeCalendarPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_LIFE_CALENDAR_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    showEventBadges:
      typeof obj.showEventBadges === "boolean"
        ? obj.showEventBadges
        : DEFAULT_LIFE_CALENDAR_PREFS.showEventBadges,
    defaultExpandAll:
      typeof obj.defaultExpandAll === "boolean"
        ? obj.defaultExpandAll
        : DEFAULT_LIFE_CALENDAR_PREFS.defaultExpandAll,
    cellMinHeight: clampInt(
      obj.cellMinHeight,
      CALENDAR_MIN_CELL_HEIGHT,
      CALENDAR_MAX_CELL_HEIGHT,
      DEFAULT_LIFE_CALENDAR_PREFS.cellMinHeight,
    ),
    widthPercent: clampInt(
      obj.widthPercent,
      CALENDAR_MIN_WIDTH_PERCENT,
      CALENDAR_MAX_WIDTH_PERCENT,
      DEFAULT_LIFE_CALENDAR_PREFS.widthPercent,
    ),
    stylePreset:
      typeof obj.stylePreset === "string" && STYLE_PRESET_SET.has(obj.stylePreset)
        ? (obj.stylePreset as CalendarStylePreset)
        : DEFAULT_LIFE_CALENDAR_PREFS.stylePreset,
    barFontSize: clampInt(
      obj.barFontSize,
      CALENDAR_MIN_BAR_FONT_SIZE,
      CALENDAR_MAX_BAR_FONT_SIZE,
      DEFAULT_LIFE_CALENDAR_PREFS.barFontSize,
    ),
    weekStart:
      typeof obj.weekStart === "string" && WEEK_START_SET.has(obj.weekStart)
        ? (obj.weekStart as CalendarWeekStart)
        : DEFAULT_LIFE_CALENDAR_PREFS.weekStart,
  };
}

export function parseLifeCalendarPrefs(raw: unknown): LifeCalendarPrefs {
  if (raw === null || raw === undefined || raw === "") {
    return { ...DEFAULT_LIFE_CALENDAR_PREFS };
  }
  if (typeof raw === "string") {
    try {
      return normalizeLifeCalendarPrefs(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_LIFE_CALENDAR_PREFS };
    }
  }
  return normalizeLifeCalendarPrefs(raw);
}

export function serializeLifeCalendarPrefs(prefs: LifeCalendarPrefs): string {
  return JSON.stringify(normalizeLifeCalendarPrefs(prefs));
}
