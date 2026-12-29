export type CalendarStylePreset = "classic" | "notion" | "weekend_tint";
export type CalendarColorBy = "priority" | "category";
export type CalendarWeekStart = "monday" | "sunday";

export interface TaskCalendarPrefs {
  showTaskTags: boolean;
  defaultExpandAll: boolean;
  cellMinHeight: number;
  widthPercent: number;
  stylePreset: CalendarStylePreset;
  barFontSize: number;
  colorBy: CalendarColorBy;
  weekStart: CalendarWeekStart;
}

export const CALENDAR_MIN_CELL_HEIGHT = 110;
export const CALENDAR_MAX_CELL_HEIGHT = 260;
export const CALENDAR_MIN_WIDTH_PERCENT = 60;
export const CALENDAR_MAX_WIDTH_PERCENT = 100;
export const CALENDAR_MIN_BAR_FONT_SIZE = 11;
export const CALENDAR_MAX_BAR_FONT_SIZE = 18;

export const DEFAULT_TASK_CALENDAR_PREFS: TaskCalendarPrefs = {
  showTaskTags: true,
  defaultExpandAll: false,
  cellMinHeight: 168,
  widthPercent: 100,
  stylePreset: "classic",
  barFontSize: 13,
  colorBy: "priority",
  weekStart: "monday",
};

export const CALENDAR_HEIGHT_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "紧凑", value: 120 },
  { label: "标准", value: 168 },
  { label: "宽松", value: 224 },
];

export const CALENDAR_WIDTH_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "窄版", value: 72 },
  { label: "标准", value: 85 },
  { label: "宽屏", value: 94 },
  { label: "铺满", value: 100 },
];

export const CALENDAR_BAR_FONT_SIZE_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "小", value: 11 },
  { label: "标准", value: 13 },
  { label: "大", value: 15 },
  { label: "特大", value: 17 },
];

const STYLE_PRESET_SET = new Set<string>(["classic", "notion", "weekend_tint"]);
const COLOR_BY_SET = new Set<string>(["priority", "category"]);
const WEEK_START_SET = new Set<string>(["monday", "sunday"]);

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeTaskCalendarPrefs(raw: unknown): TaskCalendarPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_TASK_CALENDAR_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    showTaskTags:
      typeof obj.showTaskTags === "boolean"
        ? obj.showTaskTags
        : DEFAULT_TASK_CALENDAR_PREFS.showTaskTags,
    defaultExpandAll:
      typeof obj.defaultExpandAll === "boolean"
        ? obj.defaultExpandAll
        : DEFAULT_TASK_CALENDAR_PREFS.defaultExpandAll,
    cellMinHeight: clampInt(
      obj.cellMinHeight,
      CALENDAR_MIN_CELL_HEIGHT,
      CALENDAR_MAX_CELL_HEIGHT,
      DEFAULT_TASK_CALENDAR_PREFS.cellMinHeight,
    ),
    widthPercent: clampInt(
      obj.widthPercent,
      CALENDAR_MIN_WIDTH_PERCENT,
      CALENDAR_MAX_WIDTH_PERCENT,
      DEFAULT_TASK_CALENDAR_PREFS.widthPercent,
    ),
    stylePreset:
      typeof obj.stylePreset === "string" && STYLE_PRESET_SET.has(obj.stylePreset)
        ? (obj.stylePreset as CalendarStylePreset)
        : DEFAULT_TASK_CALENDAR_PREFS.stylePreset,
    barFontSize: clampInt(
      obj.barFontSize,
      CALENDAR_MIN_BAR_FONT_SIZE,
      CALENDAR_MAX_BAR_FONT_SIZE,
      DEFAULT_TASK_CALENDAR_PREFS.barFontSize,
    ),
    colorBy:
      typeof obj.colorBy === "string" && COLOR_BY_SET.has(obj.colorBy)
        ? (obj.colorBy as CalendarColorBy)
        : DEFAULT_TASK_CALENDAR_PREFS.colorBy,
    weekStart:
      typeof obj.weekStart === "string" && WEEK_START_SET.has(obj.weekStart)
        ? (obj.weekStart as CalendarWeekStart)
        : DEFAULT_TASK_CALENDAR_PREFS.weekStart,
  };
}

export function parseTaskCalendarPrefs(raw: unknown): TaskCalendarPrefs {
  if (raw === null || raw === undefined || raw === "") {
    return { ...DEFAULT_TASK_CALENDAR_PREFS };
  }
  if (typeof raw === "string") {
    try {
      return normalizeTaskCalendarPrefs(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_TASK_CALENDAR_PREFS };
    }
  }
  return normalizeTaskCalendarPrefs(raw);
}

export function serializeTaskCalendarPrefs(prefs: TaskCalendarPrefs): string {
  return JSON.stringify(normalizeTaskCalendarPrefs(prefs));
}

export interface CalendarLayoutMetrics {
  barHeight: number;
  barRowGap: number;
  lanePitch: number;
  maxMonthLanes: number;
  hourRowHeight: number;
}

export function deriveCalendarMetrics(
  cellMinHeight: number,
  barFontSize: number = DEFAULT_TASK_CALENDAR_PREFS.barFontSize,
): CalendarLayoutMetrics {
  const height = clampInt(
    cellMinHeight,
    CALENDAR_MIN_CELL_HEIGHT,
    CALENDAR_MAX_CELL_HEIGHT,
    DEFAULT_TASK_CALENDAR_PREFS.cellMinHeight,
  );
  const fontSize = clampInt(
    barFontSize,
    CALENDAR_MIN_BAR_FONT_SIZE,
    CALENDAR_MAX_BAR_FONT_SIZE,
    DEFAULT_TASK_CALENDAR_PREFS.barFontSize,
  );
  const minBarForFont = fontSize <= 13 ? 0 : fontSize + 15;
  const hourRowHeight = Math.max(48, Math.min(104, Math.round(height * 0.4)));

  let baseBarHeight = 30;
  let barRowGap = 6;
  let maxMonthLanes = 4;
  if (height <= 132) {
    baseBarHeight = 26;
    barRowGap = 4;
    maxMonthLanes = 3;
  } else if (height >= 210) {
    baseBarHeight = 34;
    barRowGap = 6;
    maxMonthLanes = 5;
  }

  const barHeight = Math.max(baseBarHeight, minBarForFont);
  return {
    barHeight,
    barRowGap,
    lanePitch: barHeight + barRowGap,
    maxMonthLanes,
    hourRowHeight,
  };
}
