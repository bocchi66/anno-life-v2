export const TASK_CATEGORY_COLOR_KEYS = [
  "yellow",
  "pink",
  "purple",
  "green",
  "red",
  "blue",
  "orange",
  "teal",
  "gray",
] as const;

export type TaskCategoryColor = (typeof TASK_CATEGORY_COLOR_KEYS)[number];

export interface TaskCategoryOption {
  name: string;
  color: TaskCategoryColor;
}

export const TASK_CATEGORY_STYLES: Record<
  TaskCategoryColor,
  {
    label: string;
    pillClass: string;
    dotClass: string;
  }
> = {
  yellow: {
    label: "琥珀黄",
    pillClass:
      "border-amber-500/25 bg-amber-500/14 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/16 dark:text-amber-200",
    dotClass: "bg-amber-400",
  },
  pink: {
    label: "樱花粉",
    pillClass:
      "border-pink-500/25 bg-pink-500/14 text-pink-800 dark:border-pink-400/25 dark:bg-pink-400/16 dark:text-pink-200",
    dotClass: "bg-pink-400",
  },
  purple: {
    label: "薰衣紫",
    pillClass:
      "border-purple-500/25 bg-purple-500/14 text-purple-800 dark:border-purple-400/25 dark:bg-purple-400/16 dark:text-purple-200",
    dotClass: "bg-purple-400",
  },
  green: {
    label: "薄荷绿",
    pillClass:
      "border-emerald-500/25 bg-emerald-500/14 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/16 dark:text-emerald-200",
    dotClass: "bg-emerald-400",
  },
  red: {
    label: "珊瑚红",
    pillClass:
      "border-rose-500/25 bg-rose-500/14 text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/16 dark:text-rose-200",
    dotClass: "bg-rose-400",
  },
  blue: {
    label: "晴空蓝",
    pillClass:
      "border-sky-500/25 bg-sky-500/14 text-sky-800 dark:border-sky-400/25 dark:bg-sky-400/16 dark:text-sky-200",
    dotClass: "bg-sky-400",
  },
  orange: {
    label: "落日橙",
    pillClass:
      "border-orange-500/25 bg-orange-500/14 text-orange-800 dark:border-orange-400/25 dark:bg-orange-400/16 dark:text-orange-200",
    dotClass: "bg-orange-400",
  },
  teal: {
    label: "湖水青",
    pillClass:
      "border-teal-500/25 bg-teal-500/14 text-teal-800 dark:border-teal-400/25 dark:bg-teal-400/16 dark:text-teal-200",
    dotClass: "bg-teal-400",
  },
  gray: {
    label: "云雾灰",
    pillClass:
      "border-zinc-400/25 bg-zinc-500/12 text-zinc-700 dark:border-zinc-400/25 dark:bg-zinc-400/16 dark:text-zinc-200",
    dotClass: "bg-zinc-400",
  },
};

export const DEFAULT_TASK_CATEGORIES: TaskCategoryOption[] = [
  { name: "个人", color: "yellow" },
  { name: "工作", color: "pink" },
  { name: "学习", color: "purple" },
  { name: "娱乐", color: "green" },
  { name: "家庭", color: "red" },
  { name: "旅行", color: "blue" },
  { name: "运动", color: "orange" },
];

const VALID_COLOR_SET = new Set<string>(TASK_CATEGORY_COLOR_KEYS);

export function normalizeCategoryColor(raw: unknown, fallback: TaskCategoryColor = "blue"): TaskCategoryColor {
  return typeof raw === "string" && VALID_COLOR_SET.has(raw) ? (raw as TaskCategoryColor) : fallback;
}

export function normalizeTaskCategoryList(items: unknown[]): TaskCategoryOption[] {
  const seen = new Set<string>();
  const out: TaskCategoryOption[] = [];
  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { name?: unknown; color?: unknown };
    const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 24) : "";
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({
      name,
      color: normalizeCategoryColor(obj.color, TASK_CATEGORY_COLOR_KEYS[out.length % TASK_CATEGORY_COLOR_KEYS.length]),
    });
    if (out.length >= 40) break;
  }
  return out;
}

export function parseTaskCategories(raw: unknown): TaskCategoryOption[] {
  if (raw === null || raw === undefined || raw === "") {
    return DEFAULT_TASK_CATEGORIES;
  }
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return DEFAULT_TASK_CATEGORIES;
    }
  }
  if (!Array.isArray(parsed)) {
    return DEFAULT_TASK_CATEGORIES;
  }
  return normalizeTaskCategoryList(parsed);
}

export function serializeTaskCategories(list: TaskCategoryOption[]): string {
  return JSON.stringify(normalizeTaskCategoryList(list));
}

export function getTaskCategoryStyle(color: TaskCategoryColor) {
  return TASK_CATEGORY_STYLES[color] ?? TASK_CATEGORY_STYLES.gray;
}

export function hashTagColor(tag: string): TaskCategoryColor {
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return TASK_CATEGORY_COLOR_KEYS[hash % TASK_CATEGORY_COLOR_KEYS.length] ?? "gray";
}

export function resolveTagStyle(tag: string, categories: TaskCategoryOption[] = DEFAULT_TASK_CATEGORIES) {
  const matched = categories.find((c) => c.name === tag);
  const color = matched ? matched.color : hashTagColor(tag);
  return {
    color,
    ...getTaskCategoryStyle(color),
  };
}
