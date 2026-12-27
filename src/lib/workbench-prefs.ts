export const WORKBENCH_MODULE_GROUPS = [
  { key: "daily", label: "日常" },
  { key: "growth", label: "成长" },
  { key: "life", label: "生活管理" },
  { key: "insights", label: "回望与统计" },
] as const;

export const WORKBENCH_MODULES = [
  {
    id: "tasks",
    group: "daily",
    label: "日历待办",
    desc: "月/周/日视图日程、清单与看板",
    href: "/tasks",
  },
  {
    id: "memos",
    group: "daily",
    label: "Memos 笔记",
    desc: "闪念卡片流、标签树与附件",
    href: "/memos",
  },
  {
    id: "docs",
    group: "daily",
    label: "长文档",
    desc: "知识库、底层逻辑与里程碑笔记",
    href: "/memos/docs",
  },
  {
    id: "goals",
    group: "growth",
    label: "目标 OKR",
    desc: "专注领域、长期目标与关键结果",
    href: "/goals",
  },
  {
    id: "projects",
    group: "growth",
    label: "我的项目",
    desc: "跨周项目推进与待办关联",
    href: "/projects",
  },
  {
    id: "habits",
    group: "growth",
    label: "习惯打卡",
    desc: "每日/每周打卡与连续记录",
    href: "/habits",
  },
  {
    id: "finance",
    group: "life",
    label: "财务账户",
    desc: "收支账单、预算与微信/支付宝 CSV 导入",
    href: "/finance",
  },
  {
    id: "assets",
    group: "life",
    label: "物品账户",
    desc: "耐用品与订阅清单、日均持有成本",
    href: "/assets",
  },
  {
    id: "health",
    group: "life",
    label: "健康账户",
    desc: "身体指标趋势、动作库与训练日志",
    href: "/health",
  },
  {
    id: "focus",
    group: "life",
    label: "专注与金币",
    desc: "番茄计时、金币账本与奖励商店",
    href: "/focus",
  },
  {
    id: "archive",
    group: "life",
    label: "兴趣档案",
    desc: "游戏、影视、动漫、书籍与年度报告",
    href: "/archive",
  },
  {
    id: "calendar",
    group: "insights",
    label: "人生日历",
    desc: "跨全系统每日事项与兴趣档案回顾",
    href: "/calendar",
  },
  {
    id: "timeline",
    group: "insights",
    label: "时间线",
    desc: "全工作台与兴趣档案按日活动流",
    href: "/timeline",
  },
  {
    id: "stats",
    group: "insights",
    label: "数据统计",
    desc: "年度多维度图表、热力图与人生报告",
    href: "/stats",
  },
  {
    id: "reviews",
    group: "insights",
    label: "周期复盘",
    desc: "周/月/季/年度数据聚合复盘",
    href: "/reviews",
  },
] as const;

export type WorkbenchModuleId = (typeof WORKBENCH_MODULES)[number]["id"];

export interface WorkbenchPreferences {
  displayName: string;
  defaultHome: string;
  sidebarArchiveOpen: boolean;
  hiddenModules: WorkbenchModuleId[];
}

export const DEFAULT_WORKBENCH_PREFERENCES: WorkbenchPreferences = {
  displayName: "Anon Life",
  defaultHome: "/",
  sidebarArchiveOpen: false,
  hiddenModules: [],
};

export const DEFAULT_HOME_OPTIONS = [
  { value: "/", label: "今日总览（/）" },
  { value: "/tasks", label: "日历待办（/tasks）" },
  { value: "/calendar", label: "人生日历（/calendar）" },
  { value: "/timeline", label: "时间线（/timeline）" },
  { value: "/stats", label: "数据统计（/stats）" },
  { value: "/memos", label: "Memos 笔记（/memos）" },
  { value: "/archive", label: "兴趣档案（/archive）" },
] as const;

const VALID_MODULE_IDS = new Set<string>(WORKBENCH_MODULES.map((m) => m.id));
const MODULE_ORDER = new Map<string, number>(WORKBENCH_MODULES.map((m, idx) => [m.id, idx]));
const VALID_DEFAULT_HOMES = new Set<string>(DEFAULT_HOME_OPTIONS.map((o) => o.value));

export function parseHiddenModules(raw: unknown): WorkbenchModuleId[] {
  const parts: string[] = Array.isArray(raw)
    ? raw.map((v) => String(v))
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const unique = new Set<WorkbenchModuleId>();
  for (const part of parts) {
    const trimmed = part.trim();
    if (VALID_MODULE_IDS.has(trimmed)) {
      unique.add(trimmed as WorkbenchModuleId);
    }
  }
  return [...unique].sort((a, b) => (MODULE_ORDER.get(a) ?? 0) - (MODULE_ORDER.get(b) ?? 0));
}

export function serializeHiddenModules(ids: Iterable<string>): string {
  return parseHiddenModules([...ids]).join(",");
}

export function resolveDefaultHomePath(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  return VALID_DEFAULT_HOMES.has(trimmed) ? trimmed : "/";
}

export function resolveDisplayName(raw: unknown): string {
  if (typeof raw !== "string") return "Anon Life";
  const trimmed = raw.trim();
  if (!trimmed) return "Anon Life";
  return trimmed.slice(0, 40);
}
