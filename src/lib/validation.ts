import { z } from "zod";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export const mediaTypeSchema = z.enum([
  "game",
  "movie",
  "tv",
  "documentary",
  "anime_series",
  "anime_movie",
  "book",
  "light_novel",
  "essay",
  "knowledge",
  "comic",
]);

export const entryStatusSchema = z.enum([
  "wishlist",
  "planned",
  "in_progress",
  "long_term",
  "completed",
  "on_hold",
  "dropped",
]);

export const providerSchema = z.enum([
  "steam",
  "igdb",
  "rawg",
  "tmdb",
  "bangumi",
  "anilist",
  "openlibrary",
  "googlebooks",
  "imdb",
  "isbn13",
  "manual",
]);

export const logKindSchema = z.enum([
  "watch",
  "episode_watch",
  "read_session",
  "status_change",
  "note",
]);

const nullableDate = z
  .union([
    z.literal(""),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式需为 YYYY-MM-DD"),
    z.null(),
  ])
  .optional()
  .transform((value) => (value === "" ? null : value));

const nullableNumber = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return value === null ? null : undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  });

export const entryUpdateSchema = z.object({
  status: entryStatusSchema.optional(),
  rating: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === null || value === undefined || value === "") return value === null ? null : undefined;
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : undefined;
    }),
  progress: nullableNumber,
  progressTotal: nullableNumber,
  totalTimeMin: nullableNumber,
  startedAt: nullableDate,
  finishedAt: nullableDate,
  completion: z.enum(["none", "main", "main_extra", "completionist"]).optional(),
  platform: z.union([z.string(), z.null()]).optional(),
  favorite: z.boolean().optional(),
  privateNote: z.union([z.string(), z.null()]).optional(),
  source: z.enum(["manual", "steam_import", "bangumi_import", "csv_import"]).optional(),
});

export const entryCreateSchema = z.object({
  itemId: z.string().uuid().optional(),
  provider: providerSchema.optional(),
  externalId: z.string().min(1).optional(),
  type: mediaTypeSchema.optional(),
  sourceType: z.enum(["movie", "tv"]).optional(),
  status: entryStatusSchema.optional(),
  rating: z.union([z.number(), z.string(), z.null()]).optional(),
  progress: z.union([z.number(), z.string(), z.null()]).optional(),
  progressTotal: z.union([z.number(), z.string(), z.null()]).optional(),
  totalTimeMin: z.union([z.number(), z.string(), z.null()]).optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  completion: z.enum(["none", "main", "main_extra", "completionist"]).optional(),
  platform: z.string().optional(),
  favorite: z.boolean().optional(),
  privateNote: z.string().optional(),
  source: z.enum(["manual", "steam_import", "bangumi_import", "csv_import"]).optional(),
});

export const logCreateSchema = z.object({
  kind: logKindSchema,
  occurredAt: z.string().optional(),
  durationMin: nullableNumber,
  progressFrom: nullableNumber,
  progressTo: nullableNumber,
  content: z.string().max(20000).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
  season: z.number().int().min(1).optional(),
  episode: z.number().int().min(0).optional(),
  /** Mark several episodes at once (used when clicking an episode to cascade). */
  episodes: z
    .array(
      z.object({
        season: z.number().int().min(1),
        episode: z.number().int().min(0),
      }),
    )
    .max(1000)
    .optional(),
});

export const logUpdateSchema = z.object({
  durationMin: nullableNumber,
  progressFrom: nullableNumber,
  progressTo: nullableNumber,
  content: z.union([z.string(), z.null()]).optional(),
  occurredAt: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const reviewCreateSchema = z.object({
  title: z.string().max(200).optional(),
  body: z.string().min(1).max(100000),
  spoiler: z.boolean().optional(),
  ratingSnapshot: z.union([z.number(), z.string(), z.null()]).optional(),
});

const optInt = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : undefined;
  });

const optNumber = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  });

const optText = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => (value === null || value === "" ? undefined : value));

const detailSchema = z
  .object({
    game: z
      .object({
        platforms: z.array(z.string()).optional(),
        developers: z.array(z.string()).optional(),
        publishers: z.array(z.string()).optional(),
        achievementsTotal: optInt,
        hltbMainHours: optNumber,
      })
      .optional(),
    video: z
      .object({
        runtimeMin: optInt,
        seasonsCount: optInt,
        episodesCount: optInt,
        status: optText,
        studio: z.array(z.string()).optional(),
        network: z.array(z.string()).optional(),
        seasonYear: optInt,
        season: optText,
      })
      .optional(),
    book: z
      .object({
        isbn10: optText,
        isbn13: optText,
        publisher: optText,
        pageCount: optInt,
        format: optText,
        series: optText,
      })
      .optional(),
  })
  .optional();

export const manualItemSchema = z.object({
  type: mediaTypeSchema,
  title: z.string().trim().min(1).max(300),
  originalTitle: z.string().max(300).optional(),
  summary: z.string().max(20000).optional(),
  coverUrl: z.string().url().optional().or(z.literal("")),
  releaseDate: z.string().optional(),
  year: z.union([z.number(), z.string()]).optional(),
  genres: z.array(z.string()).optional(),
  countries: z.array(z.string()).optional(),
  status: entryStatusSchema.optional(),
  rating: z.union([z.number(), z.string()]).optional(),
  details: detailSchema,
});

export const itemUpdateSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  originalTitle: z.string().max(300).nullable().optional(),
  aliases: z.array(z.string().trim().max(300)).max(50).optional(),
  type: mediaTypeSchema.optional(),
  coverUrl: z.string().trim().max(2048).nullable().optional(),
  backdropUrl: z.string().trim().max(2048).nullable().optional(),
  summary: z.string().max(20000).nullable().optional(),
  releaseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  year: z.number().int().min(0).max(3000).nullable().optional(),
  genres: z.array(z.string().trim().max(80)).max(30).optional(),
  countries: z.array(z.string().trim().max(80)).max(30).optional(),
  languages: z.array(z.string().trim().max(80)).max(30).optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  type: mediaTypeSchema,
  providers: z.string().optional(),
});

export const steamAccountSchema = z.object({
  steamIdOrUrl: z.string().trim().min(2),
});

export const steamImportSchema = z.object({
  importRule: z
    .object({
      playtime: z.enum(["library", "owned", "completed"]).optional(),
      skipNoPlaytime: z.boolean().optional(),
      staleDays: z.number().int().positive().optional(),
      refreshMetadata: z.boolean().optional(),
    })
    .optional(),
});

export const settingsPatchSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(200),
});

export const collectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  entryIds: z.array(z.string().uuid()).optional(),
});

/* ----------------------------------------------------------- workbench m1 */

export const taskStatusSchema = z.enum(["todo", "in_progress", "done", "cancelled"]);
export const taskPrioritySchema = z.enum(["p1", "p2", "p3", "p4"]);

export const taskRecurrenceSchema = z.object({
  freq: z.enum(["daily", "weekly", "monthly"]),
  interval: z.number().int().min(1).max(365).default(1),
  byWeekday: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "截止日期格式需为 YYYY-MM-DD")
    .optional(),
});

const nullableIsoTimestamp = z
  .union([
    z.literal(""),
    z.string().refine((value) => !Number.isNaN(Date.parse(value)), "时间戳格式不合法"),
    z.null(),
  ])
  .optional()
  .transform((value) => (value === "" ? null : value));

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1, "任务标题不能为空").max(300),
    description: z.string().max(20000).nullable().optional(),
    status: taskStatusSchema.optional().default("todo"),
    priority: taskPrioritySchema.optional().default("p2"),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
    isAllDay: z.boolean().optional().default(true),
    startDate: nullableDate,
    dueDate: nullableDate,
    startAt: nullableIsoTimestamp,
    endAt: nullableIsoTimestamp,
    recurrenceRule: taskRecurrenceSchema.nullable().optional(),
    sortOrder: z.number().int().min(-100000).max(100000).optional().default(0),
    projectId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    linkedItemId: z.string().uuid().nullable().optional(),
    subtasks: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(300),
          completed: z.boolean().optional().default(false),
        }),
      )
      .max(50)
      .optional(),
  })
  .refine((d) => !(d.startDate && d.dueDate && d.startDate > d.dueDate), {
    message: "截止日期不能早于开始日期",
    path: ["dueDate"],
  });

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1, "任务标题不能为空").max(300).optional(),
    description: z.string().max(20000).nullable().optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    isAllDay: z.boolean().optional(),
    startDate: nullableDate,
    dueDate: nullableDate,
    startAt: nullableIsoTimestamp,
    endAt: nullableIsoTimestamp,
    recurrenceRule: taskRecurrenceSchema.nullable().optional(),
    sortOrder: z.number().int().min(-100000).max(100000).optional(),
    projectId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    linkedItemId: z.string().uuid().nullable().optional(),
  })
  .refine((d) => !(d.startDate && d.dueDate && d.startDate > d.dueDate), {
    message: "截止日期不能早于开始日期",
    path: ["dueDate"],
  });

export const subtaskCreateSchema = z.object({
  title: z.string().trim().min(1, "子任务标题不能为空").max(300),
  completed: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const subtaskUpdateSchema = z.object({
  title: z.string().trim().min(1, "子任务标题不能为空").max(300).optional(),
  completed: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const memoCreateSchema = z.object({
  content: z.string().trim().min(1, "Memo 内容不能为空").max(50000),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  pinned: z.boolean().optional().default(false),
  attachmentIds: z.array(z.string().uuid()).max(20).optional().default([]),
  linkedItemId: z.string().uuid().nullable().optional(),
  source: z.enum(["web", "api"]).optional().default("web"),
});

export const memoUpdateSchema = z.object({
  content: z.string().trim().min(1, "Memo 内容不能为空").max(50000).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  attachmentIds: z.array(z.string().uuid()).max(20).optional(),
  linkedItemId: z.string().uuid().nullable().optional(),
});

export const memoRelationCreateSchema = z.object({
  relatedMemoId: z.string().uuid(),
  relationType: z.enum(["reference", "comment"]).optional().default("reference"),
});

export const documentCreateSchema = z.object({
  title: z.string().trim().min(1, "文档标题不能为空").max(300),
  category: z.string().trim().min(1).max(60).optional().default("知识笔记"),
  folderId: z.string().uuid("无效的文件夹 ID").nullable().optional(),
  content: z.string().max(200000).optional().default(""),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  pinned: z.boolean().optional().default(false),
});

export const documentUpdateSchema = z.object({
  title: z.string().trim().min(1, "文档标题不能为空").max(300).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  folderId: z.string().uuid("无效的文件夹 ID").nullable().optional(),
  content: z.string().max(200000).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
});

export const documentFolderCreateSchema = z.object({
  name: z.string().trim().min(1, "文件夹名称不能为空").max(48, "文件夹名称最多 48 字"),
  parentId: z.string().uuid("无效的父文件夹 ID").nullable().optional().default(null),
});

export const documentFolderUpdateSchema = z.object({
  name: z.string().trim().min(1, "文件夹名称不能为空").max(48, "文件夹名称最多 48 字").optional(),
  parentId: z.string().uuid("无效的父文件夹 ID").nullable().optional(),
  sortOrder: z.number().int().min(-10000).max(10000).optional(),
});

export const documentFolderDeleteSchema = z.object({
  mode: z.enum(["move_up", "cascade"]).optional().default("move_up"),
});

export const API_TOKEN_SCOPES = ["read", "memos:write", "tasks:write"] as const;
export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];
export const apiTokenScopeSchema = z.enum(API_TOKEN_SCOPES);

export const apiTokenCreateSchema = z.object({
  name: z.string().trim().min(1, "名称不能为空").max(80),
  scopes: z
    .array(apiTokenScopeSchema)
    .min(1, "至少选择一项权限")
    .default(["read", "memos:write", "tasks:write"]),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

/* ----------------------------------------------------------- workbench m2 */

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, "颜色格式需为 #RRGGBB");

export const focusAreaCreateSchema = z.object({
  name: z.string().trim().min(1, "领域名称不能为空").max(60),
  description: z.string().max(1000).nullable().optional(),
  color: hexColorSchema.optional().default("#007AFF"),
  icon: z.string().trim().max(40).nullable().optional(),
  sortOrder: z.number().int().min(-1000).max(1000).optional().default(0),
});

export const focusAreaUpdateSchema = z.object({
  name: z.string().trim().min(1, "领域名称不能为空").max(60).optional(),
  description: z.string().max(1000).nullable().optional(),
  color: hexColorSchema.optional(),
  icon: z.string().trim().max(40).nullable().optional(),
  sortOrder: z.number().int().min(-1000).max(1000).optional(),
  archived: z.boolean().optional(),
});

export const goalStatusSchema = z.enum(["active", "completed", "paused", "archived"]);

export const goalCreateSchema = z
  .object({
    areaId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1, "目标标题不能为空").max(200),
    description: z.string().max(10000).nullable().optional(),
    status: goalStatusSchema.optional().default("active"),
    timeframe: z.string().trim().max(40).nullable().optional(),
    startDate: nullableDate,
    targetDate: nullableDate,
    isLongTerm: z.boolean().optional().default(false),
    progress: z.number().int().min(0).max(100).optional().default(0),
  })
  .refine((d) => d.isLongTerm || !(d.startDate && d.targetDate && d.startDate > d.targetDate), {
    message: "目标截止日期不能早于开始日期",
    path: ["targetDate"],
  });

export const goalUpdateSchema = z
  .object({
    areaId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1, "目标标题不能为空").max(200).optional(),
    description: z.string().max(10000).nullable().optional(),
    status: goalStatusSchema.optional(),
    timeframe: z.string().trim().max(40).nullable().optional(),
    startDate: nullableDate,
    targetDate: nullableDate,
    isLongTerm: z.boolean().optional(),
    progress: z.number().int().min(0).max(100).optional(),
  })
  .refine((d) => d.isLongTerm || !(d.startDate && d.targetDate && d.startDate > d.targetDate), {
    message: "目标截止日期不能早于开始日期",
    path: ["targetDate"],
  });

export const keyResultCreateSchema = z.object({
  title: z.string().trim().min(1, "关键结果不能为空").max(200),
  startValue: z.number().finite().optional().default(0),
  currentValue: z.number().finite().optional().default(0),
  targetValue: z.number().finite().default(100),
  unit: z.string().trim().max(24).optional().default("%"),
  weight: z.number().int().min(1).max(100).optional().default(1),
  sortOrder: z.number().int().min(0).max(1000).optional().default(0),
});

export const keyResultUpdateSchema = z.object({
  title: z.string().trim().min(1, "关键结果不能为空").max(200).optional(),
  startValue: z.number().finite().optional(),
  currentValue: z.number().finite().optional(),
  targetValue: z.number().finite().optional(),
  unit: z.string().trim().max(24).optional(),
  weight: z.number().int().min(1).max(100).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const projectStatusSchema = z.enum(["planned", "active", "on_hold", "completed", "archived"]);

export const projectCreateSchema = z
  .object({
    areaId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1, "项目名称不能为空").max(200),
    description: z.string().max(10000).nullable().optional(),
    status: projectStatusSchema.optional().default("active"),
    color: hexColorSchema.optional().default("#007AFF"),
    startDate: nullableDate,
    dueDate: nullableDate,
    isLongTerm: z.boolean().optional().default(false),
    sortOrder: z.number().int().min(-1000).max(1000).optional().default(0),
  })
  .refine((d) => d.isLongTerm || !(d.startDate && d.dueDate && d.startDate > d.dueDate), {
    message: "项目截止日期不能早于开始日期",
    path: ["dueDate"],
  });

export const projectUpdateSchema = z
  .object({
    areaId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1, "项目名称不能为空").max(200).optional(),
    description: z.string().max(10000).nullable().optional(),
    status: projectStatusSchema.optional(),
    color: hexColorSchema.optional(),
    startDate: nullableDate,
    dueDate: nullableDate,
    isLongTerm: z.boolean().optional(),
    sortOrder: z.number().int().min(-1000).max(1000).optional(),
  })
  .refine((d) => d.isLongTerm || !(d.startDate && d.dueDate && d.startDate > d.dueDate), {
    message: "项目截止日期不能早于开始日期",
    path: ["dueDate"],
  });

export const habitFrequencySchema = z.enum(["daily", "weekly", "monthly"]);

export const habitCreateSchema = z.object({
  areaId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1, "习惯名称不能为空").max(120),
  description: z.string().max(1000).nullable().optional(),
  frequencyType: habitFrequencySchema.optional().default("daily"),
  targetPerPeriod: z.number().int().min(1).max(100).optional().default(1),
  targetDays: z.array(z.number().int().min(0).max(6)).max(7).optional().default([]),
  unit: z.string().trim().max(24).nullable().optional(),
  color: hexColorSchema.optional().default("#34C759"),
  icon: z.string().trim().max(40).nullable().optional(),
  sortOrder: z.number().int().min(-1000).max(1000).optional().default(0),
});

export const habitUpdateSchema = z.object({
  areaId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1, "习惯名称不能为空").max(120).optional(),
  description: z.string().max(1000).nullable().optional(),
  frequencyType: habitFrequencySchema.optional(),
  targetPerPeriod: z.number().int().min(1).max(100).optional(),
  targetDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  unit: z.string().trim().max(24).nullable().optional(),
  color: hexColorSchema.optional(),
  icon: z.string().trim().max(40).nullable().optional(),
  sortOrder: z.number().int().min(-1000).max(1000).optional(),
  archived: z.boolean().optional(),
});

export const habitLogUpsertSchema = z.object({
  logDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "打卡日期格式需为 YYYY-MM-DD")
    .optional(),
  count: z.number().int().min(1).max(10000).optional().default(1),
  note: z.string().max(500).nullable().optional(),
});

export const reviewPeriodTypeSchema = z.enum(["weekly", "monthly", "quarterly", "yearly"]);

export const periodicReviewCreateSchema = z.object({
  periodType: reviewPeriodTypeSchema,
  periodKey: z
    .string()
    .trim()
    .regex(/^(\d{4}(-W\d{2}|-\d{2}|-Q[1-4])?)$/, "周期标识格式不合法"),
  title: z.string().trim().min(1, "标题不能为空").max(200).optional(),
});

export const periodicReviewUpdateSchema = z.object({
  title: z.string().trim().min(1, "标题不能为空").max(200).optional(),
  highlights: z.string().max(20000).nullable().optional(),
  challenges: z.string().max(20000).nullable().optional(),
  nextFocus: z.string().max(20000).nullable().optional(),
  summaryMd: z.string().max(100000).optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});

/* ----------------------------------------------------------- workbench m3 */

const requiredDateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式需为 YYYY-MM-DD");

export const financeTxTypeSchema = z.enum(["expense", "income", "transfer"]);

export const financeTxCreateSchema = z.object({
  txType: financeTxTypeSchema.optional().default("expense"),
  amountCents: z.number().int().min(1, "金额必须大于 0").max(1_000_000_000),
  currency: z.string().trim().min(1).max(10).optional().default("CNY"),
  category: z.string().trim().min(1, "分类不能为空").max(60).optional().default("其他"),
  accountName: z.string().trim().min(1).max(60).optional().default("默认账户"),
  counterparty: z.string().trim().max(120).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
  occurredOn: requiredDateStr,
  occurredAt: nullableIsoTimestamp,
  source: z
    .enum(["manual", "wechat_csv", "alipay_csv", "wechat_xlsx", "alipay_xlsx"])
    .optional()
    .default("manual"),
});

export const financeTxUpdateSchema = z.object({
  txType: financeTxTypeSchema.optional(),
  amountCents: z.number().int().min(1).max(1_000_000_000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  accountName: z.string().trim().min(1).max(60).optional(),
  counterparty: z.string().trim().max(120).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
  occurredOn: requiredDateStr.optional(),
});

export const financeBudgetUpsertSchema = z.object({
  periodKey: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "预算月份需为 YYYY-MM"),
  category: z.string().trim().min(1, "分类不能为空").max(60),
  limitCents: z.number().int().min(0).max(1_000_000_000),
});

export const financeConfigActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("addAccount"),
    name: z.string().trim().min(1, "账户名称不能为空").max(50),
  }),
  z.object({
    action: z.literal("renameAccount"),
    from: z.string().trim().min(1).max(60),
    to: z.string().trim().min(1, "新账户名称不能为空").max(50),
  }),
  z.object({
    action: z.literal("deleteAccount"),
    name: z.string().trim().min(1).max(60),
    migrateTo: z.string().trim().min(1, "请选择迁移目标账户").max(50),
  }),
  z.object({
    action: z.literal("addCategory"),
    txType: financeTxTypeSchema,
    name: z.string().trim().min(1, "分类名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("renameCategory"),
    txType: financeTxTypeSchema,
    from: z.string().trim().min(1).max(60),
    to: z.string().trim().min(1, "新分类名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("deleteCategory"),
    txType: financeTxTypeSchema,
    name: z.string().trim().min(1).max(60),
    migrateTo: z.string().trim().min(1, "请选择迁移目标分类").max(40),
  }),
  z.object({
    action: z.literal("deleteMappingRule"),
    kind: z.enum(["category", "account"]),
    rawKey: z.string().trim().min(1).max(80),
    txType: financeTxTypeSchema.optional(),
  }),
]);

export type FinanceConfigAction = z.infer<typeof financeConfigActionSchema>;

export const assetKindSchema = z.string().trim().min(1, "资产类型不能为空").max(40);
export const assetStatusSchema = z.string().trim().min(1, "当前状态不能为空").max(40);
export const assetStatusToneSchema = z.enum([
  "green",
  "orange",
  "blue",
  "purple",
  "red",
  "gray",
]);

export const assetConfigActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("addKind"),
    label: z.string().trim().min(1, "类型名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("renameKind"),
    value: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1, "新类型名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("deleteKind"),
    value: z.string().trim().min(1).max(40),
    migrateTo: z.string().trim().min(1, "请选择迁移目标类型").max(40),
  }),
  z.object({
    action: z.literal("addCategory"),
    name: z.string().trim().min(1, "分类名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("renameCategory"),
    from: z.string().trim().min(1).max(60),
    to: z.string().trim().min(1, "新分类名称不能为空").max(40),
  }),
  z.object({
    action: z.literal("deleteCategory"),
    name: z.string().trim().min(1).max(60),
    migrateTo: z.string().trim().min(1, "请选择迁移目标分类").max(40),
  }),
  z.object({
    action: z.literal("addStatus"),
    label: z.string().trim().min(1, "状态名称不能为空").max(40),
    tone: assetStatusToneSchema.optional().default("green"),
    countsAsActive: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal("updateStatus"),
    value: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1, "状态名称不能为空").max(40),
    tone: assetStatusToneSchema,
    countsAsActive: z.boolean(),
  }),
  z.object({
    action: z.literal("deleteStatus"),
    value: z.string().trim().min(1).max(40),
    migrateTo: z.string().trim().min(1, "请选择迁移目标状态").max(40),
  }),
  z.object({
    action: z.literal("resetDefaults"),
  }),
]);

export type AssetConfigAction = z.infer<typeof assetConfigActionSchema>;

export const assetCreateSchema = z
  .object({
    name: z.string().trim().min(1, "物品名称不能为空").max(160),
    kind: assetKindSchema.optional().default("long_term"),
    status: assetStatusSchema.optional().default("in_use"),
    category: z.string().trim().min(1).max(60).optional().default("数码硬件"),
    brand: z.string().trim().max(80).nullable().optional(),
    purchasePriceCents: z.number().int().min(0).max(1_000_000_000),
    resalePriceCents: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
    purchaseDate: requiredDateStr,
    retiredDate: nullableDate,
    warrantyUntil: nullableDate,
    note: z.string().max(2000).nullable().optional(),
  })
  .refine((d) => !(d.retiredDate && d.retiredDate < d.purchaseDate), {
    message: "退役/出售日期不能早于购入日期",
    path: ["retiredDate"],
  });

export const assetUpdateSchema = z
  .object({
    name: z.string().trim().min(1, "物品名称不能为空").max(160).optional(),
    kind: assetKindSchema.optional(),
    status: assetStatusSchema.optional(),
    category: z.string().trim().min(1).max(60).optional(),
    brand: z.string().trim().max(80).nullable().optional(),
    purchasePriceCents: z.number().int().min(0).max(1_000_000_000).optional(),
    resalePriceCents: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
    purchaseDate: requiredDateStr.optional(),
    retiredDate: nullableDate,
    warrantyUntil: nullableDate,
    note: z.string().max(2000).nullable().optional(),
  })
  .refine(
    (d) => !(d.purchaseDate && d.retiredDate && d.retiredDate < d.purchaseDate),
    {
      message: "退役/出售日期不能早于购入日期",
      path: ["retiredDate"],
    },
  );

export const bodyMetricUpsertSchema = z.object({
  recordedOn: requiredDateStr.optional(),
  weightKg: z.number().min(20).max(300).nullable().optional(),
  bodyFatPct: z.number().min(2).max(70).nullable().optional(),
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  restingHr: z.number().int().min(25).max(220).nullable().optional(),
  steps: z.number().int().min(0).max(200000).nullable().optional(),
  waterMl: z.number().int().min(0).max(20000).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
});

export const exerciseCreateSchema = z.object({
  name: z.string().trim().min(1, "动作名称不能为空").max(100),
  category: z.string().trim().min(1).max(40).optional().default("力量"),
  muscleGroup: z.string().trim().max(60).nullable().optional(),
  defaultUnit: z.string().trim().min(1).max(20).optional().default("次"),
  note: z.string().max(1000).nullable().optional(),
});

export const workoutExerciseEntrySchema = z.object({
  exerciseId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(100),
  sets: z.number().int().min(1).max(100).nullable().optional(),
  reps: z.number().int().min(1).max(10000).nullable().optional(),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  durationMin: z.number().int().min(0).max(1440).nullable().optional(),
  distanceKm: z.number().min(0).max(1000).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
});

export const workoutLogCreateSchema = z.object({
  workoutDate: requiredDateStr,
  title: z.string().trim().min(1, "训练标题不能为空").max(120),
  durationMin: z.number().int().min(1).max(1440).optional().default(30),
  calories: z.number().int().min(0).max(10000).nullable().optional(),
  exercises: z.array(workoutExerciseEntrySchema).max(50).optional().default([]),
  note: z.string().max(2000).nullable().optional(),
});

export const workoutLogUpdateSchema = z.object({
  workoutDate: requiredDateStr.optional(),
  title: z.string().trim().min(1, "训练标题不能为空").max(120).optional(),
  durationMin: z.number().int().min(1).max(1440).optional(),
  calories: z.number().int().min(0).max(10000).nullable().optional(),
  exercises: z.array(workoutExerciseEntrySchema).max(50).optional(),
  note: z.string().max(2000).nullable().optional(),
});

export const focusSessionCreateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional().default("专注番茄"),
  taskId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  plannedMin: z.number().int().min(1).max(480).optional().default(25),
  durationMin: z.number().int().min(1).max(480),
  status: z.enum(["completed", "aborted"]).optional().default("completed"),
  startedAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "开始时间不合法"),
  endedAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "结束时间不合法"),
  note: z.string().max(1000).nullable().optional(),
});

export const shopRewardCreateSchema = z.object({
  title: z.string().trim().min(1, "奖励名称不能为空").max(120),
  description: z.string().max(1000).nullable().optional(),
  costCoins: z.number().int().min(1, "消耗金币至少为 1").max(1_000_000),
  stock: z.number().int().min(0).max(100000).nullable().optional(),
});

export const shopRewardUpdateSchema = z.object({
  title: z.string().trim().min(1, "奖励名称不能为空").max(120).optional(),
  description: z.string().max(1000).nullable().optional(),
  costCoins: z.number().int().min(1).max(1_000_000).optional(),
  stock: z.number().int().min(0).max(100000).nullable().optional(),
  archived: z.boolean().optional(),
});

export const focusCoinConfigPatchSchema = z.object({
  coinsPerMinute: z.number().int().min(1).max(100).optional(),
  minMinutesForCoins: z.number().int().min(1).max(480).optional(),
  abortedCoinRatioPercent: z.number().int().min(0).max(100).optional(),
});

export const focusImmersivePrefsPatchSchema = z.object({
  backgroundType: z.enum(["wallpaper", "video"]).optional(),
  backgroundId: z.string().trim().min(1).max(120).optional(),
  dimOpacity: z.number().int().min(0).max(85).optional(),
  blurPx: z.number().int().min(0).max(24).optional(),
  volume: z.number().int().min(0).max(100).optional(),
  muted: z.boolean().optional(),
  preferredQuality: z.enum(["auto", "2160p", "1080p", "720p", "480p", "360p"]).optional(),
  widgetScale: z.number().int().min(60).max(150).optional(),
  widgetPosX: z.number().int().min(10).max(90).optional(),
  widgetPosY: z.number().int().min(14).max(86).optional(),
  widgetGlass: z.boolean().optional(),
  widgetGlassOpacity: z.number().int().min(10).max(80).optional(),
  videoFitMode: z.enum(["smart", "ambient", "contain", "cover"]).optional(),
});

export const focusVideoParseSchema = z.object({
  input: z.string().trim().min(1, "请输入视频链接或分享口令").max(2000),
});

export const coinAdjustSchema = z.object({
  delta: z
    .number()
    .int()
    .refine((v) => v !== 0, "金币变动值不能为 0"),
  reason: z.string().trim().min(1, "请填写变更原因").max(200),
});
