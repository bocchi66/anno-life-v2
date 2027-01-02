import {
  type AnyPgColumn,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* ------------------------------------------------------------------ enums */

export const mediaTypeEnum = pgEnum("media_type", [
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

export const entryStatusEnum = pgEnum("entry_status", [
  "wishlist",
  "planned",
  "in_progress",
  "long_term",
  "completed",
  "on_hold",
  "dropped",
]);

export const gameCompletionEnum = pgEnum("game_completion", [
  "none",
  "main",
  "main_extra",
  "completionist",
]);

export const entrySourceEnum = pgEnum("entry_source", [
  "manual",
  "steam_import",
  "bangumi_import",
  "csv_import",
]);

export const logKindEnum = pgEnum("log_kind", [
  "watch",
  "episode_watch",
  "read_session",
  "status_change",
  "note",
]);

export const providerEnum = pgEnum("provider", [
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

/* ------------------------------------------------------------------ items */

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: mediaTypeEnum("type").notNull(),
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    coverUrl: text("cover_url"),
    coverLocal: text("cover_local"),
    backdropUrl: text("backdrop_url"),
    summary: text("summary"),
    releaseDate: date("release_date"),
    year: integer("year"),
    genres: text("genres").array().notNull().default(sql`'{}'::text[]`),
    countries: text("countries").array().notNull().default(sql`'{}'::text[]`),
    languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
    externalRating: jsonb("external_rating").$type<Record<string, number | string>>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    metadataUpdatedAt: timestamp("metadata_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("items_type_year_idx").on(t.type, t.year),
    index("items_title_idx").on(t.title),
    index("items_updated_idx").on(t.updatedAt),
    index("items_release_date_idx").on(t.releaseDate),
  ],
);

export const externalIds = pgTable(
  "external_ids",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    provider: providerEnum("provider").notNull(),
    externalId: text("external_id").notNull(),
    url: text("url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("external_ids_provider_external_idx").on(t.provider, t.externalId),
    index("external_ids_item_idx").on(t.itemId),
  ],
);

/* --------------------------------------------------------------- details  */

export const gameDetails = pgTable("game_details", {
  itemId: uuid("item_id")
    .primaryKey()
    .references(() => items.id, { onDelete: "cascade" }),
  platforms: text("platforms").array().notNull().default(sql`'{}'::text[]`),
  developers: text("developers").array().notNull().default(sql`'{}'::text[]`),
  publishers: text("publishers").array().notNull().default(sql`'{}'::text[]`),
  steamAppid: integer("steam_appid"),
  achievementsTotal: integer("achievements_total"),
  achievementsUnlocked: integer("achievements_unlocked"),
  hltbMainHours: numeric("hltb_main_hours", { precision: 6, scale: 1 }),
});

export const videoDetails = pgTable("video_details", {
  itemId: uuid("item_id")
    .primaryKey()
    .references(() => items.id, { onDelete: "cascade" }),
  runtimeMin: integer("runtime_min"),
  seasonsCount: integer("seasons_count"),
  episodesCount: integer("episodes_count"),
  status: text("status"),
  studio: text("studio").array().notNull().default(sql`'{}'::text[]`),
  network: text("network").array().notNull().default(sql`'{}'::text[]`),
  seasonYear: integer("season_year"),
  season: text("season"),
});

export const bookDetails = pgTable("book_details", {
  itemId: uuid("item_id")
    .primaryKey()
    .references(() => items.id, { onDelete: "cascade" }),
  isbn10: text("isbn10"),
  isbn13: text("isbn13"),
  publisher: text("publisher"),
  pageCount: integer("page_count"),
  format: text("format"),
  series: text("series"),
  seriesIndex: numeric("series_index", { precision: 6, scale: 2 }),
});

/* --------------------------------------------------------------- persons  */

export const persons = pgTable(
  "persons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    originalName: text("original_name"),
    imageUrl: text("image_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("persons_name_idx").on(t.name)],
);

export const itemPersons = pgTable(
  "item_persons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    character: text("character"),
    ordering: integer("ordering").notNull().default(0),
  },
  (t) => [index("item_persons_item_idx").on(t.itemId)],
);

/* --------------------------------------------------------------- entries  */

export const entries = pgTable(
  "entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    status: entryStatusEnum("status").notNull().default("planned"),
    rating: numeric("rating", { precision: 3, scale: 1 }),
    progress: integer("progress"),
    progressTotal: integer("progress_total"),
    totalTimeMin: integer("total_time_min"),
    startedAt: date("started_at"),
    finishedAt: date("finished_at"),
    completion: gameCompletionEnum("completion").notNull().default("none"),
    platform: text("platform"),
    favorite: boolean("favorite").notNull().default(false),
    privateNote: text("private_note"),
    source: entrySourceEnum("source").notNull().default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("entries_item_unique").on(t.itemId),
    index("entries_status_idx").on(t.status),
    index("entries_updated_idx").on(t.updatedAt),
    index("entries_status_finished_idx").on(t.status, t.finishedAt),
    index("entries_status_updated_idx").on(t.status, t.updatedAt),
    index("entries_started_idx").on(t.startedAt),
    index("entries_finished_idx").on(t.finishedAt),
    index("entries_rating_idx").on(t.rating),
    index("entries_total_time_idx").on(t.totalTimeMin),
  ],
);

export const logs = pgTable(
  "logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    kind: logKindEnum("kind").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    durationMin: integer("duration_min"),
    progressFrom: integer("progress_from"),
    progressTo: integer("progress_to"),
    content: text("content"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("logs_entry_idx").on(t.entryId),
    index("logs_occurred_idx").on(t.occurredAt),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    title: text("title"),
    body: text("body").notNull(),
    ratingSnapshot: numeric("rating_snapshot", { precision: 3, scale: 1 }),
    spoiler: boolean("spoiler").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reviews_entry_idx").on(t.entryId),
    index("reviews_created_idx").on(t.createdAt),
  ],
);

/* ---------------------------------------------------------- collections */

export const collections = pgTable("collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collectionEntries = pgTable(
  "collection_entries",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    ordering: integer("ordering").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.entryId] }),
    index("collection_entries_entry_idx").on(t.entryId),
  ],
);

/* --------------------------------------------------------------- system  */

export const linkedAccounts = pgTable("linked_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull().unique(),
  externalUserId: text("external_user_id").notNull(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  settings: jsonb("settings").$type<Record<string, unknown>>(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    stats: jsonb("stats").$type<Record<string, unknown>>(),
    error: text("error"),
    log: text("log"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sync_runs_created_idx").on(t.createdAt)],
);

export const providerCache = pgTable(
  "provider_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    requestKey: text("request_key").notNull(),
    response: jsonb("response"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("provider_cache_key_idx").on(t.provider, t.requestKey)],
);

/* ----------------------------------------------------------- workbench m1 */

export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "done",
  "cancelled",
]);

export const taskPriorityEnum = pgEnum("task_priority", ["p1", "p2", "p3", "p4"]);

export interface TaskRecurrenceRule {
  freq: "daily" | "weekly" | "monthly";
  interval: number;
  byWeekday?: number[];
  until?: string;
}

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    status: taskStatusEnum("status").notNull().default("todo"),
    priority: taskPriorityEnum("priority").notNull().default("p2"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    isAllDay: boolean("is_all_day").notNull().default(true),
    startDate: date("start_date"),
    dueDate: date("due_date"),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    recurrenceRule: jsonb("recurrence_rule").$type<TaskRecurrenceRule | null>(),
    recurrenceParentId: uuid("recurrence_parent_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    projectId: uuid("project_id").references((): AnyPgColumn => projects.id, { onDelete: "set null" }),
    goalId: uuid("goal_id").references((): AnyPgColumn => goals.id, { onDelete: "set null" }),
    linkedItemId: uuid("linked_item_id").references(() => items.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tasks_start_due_idx").on(t.startDate, t.dueDate),
    index("tasks_due_status_idx").on(t.dueDate, t.status),
    index("tasks_status_order_idx").on(t.status, t.sortOrder),
    index("tasks_completed_idx").on(t.completedAt),
    index("tasks_project_idx").on(t.projectId),
    index("tasks_goal_idx").on(t.goalId),
    index("tasks_updated_idx").on(t.updatedAt),
    index("tasks_created_idx").on(t.createdAt),
  ],
);

export const taskSubtasks = pgTable(
  "task_subtasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    completed: boolean("completed").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("task_subtasks_task_idx").on(t.taskId, t.sortOrder)],
);

export const memos = pgTable(
  "memos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    content: text("content").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    pinned: boolean("pinned").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    attachmentIds: uuid("attachment_ids").array().notNull().default(sql`'{}'::uuid[]`),
    linkedItemId: uuid("linked_item_id").references(() => items.id, { onDelete: "set null" }),
    source: text("source").notNull().default("web"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("memos_archived_pinned_created_idx").on(t.archived, t.pinned, t.createdAt),
    index("memos_archived_created_idx").on(t.archived, t.createdAt),
    index("memos_created_idx").on(t.createdAt),
  ],
);

export const memoRelations = pgTable(
  "memo_relations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id, { onDelete: "cascade" }),
    relatedMemoId: uuid("related_memo_id")
      .notNull()
      .references(() => memos.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull().default("reference"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("memo_relations_unique_idx").on(t.memoId, t.relatedMemoId, t.relationType),
    index("memo_relations_related_idx").on(t.relatedMemoId),
  ],
);

export const documentFolders = pgTable(
  "document_folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => documentFolders.id, {
      onDelete: "set null",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("document_folders_parent_order_idx").on(t.parentId, t.sortOrder, t.name)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    category: text("category").notNull().default("知识笔记"),
    folderId: uuid("folder_id").references(() => documentFolders.id, {
      onDelete: "set null",
    }),
    content: text("content").notNull().default(""),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    pinned: boolean("pinned").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("documents_category_updated_idx").on(t.archived, t.category, t.updatedAt),
    index("documents_folder_updated_idx").on(t.archived, t.folderId, t.updatedAt),
    index("documents_archived_updated_idx").on(t.archived, t.updatedAt),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storagePath: text("storage_path").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("attachments_storage_path_idx").on(t.storagePath),
    index("attachments_entity_idx").on(t.entityType, t.entityId),
  ],
);

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: text("token_hash").notNull(),
    scopes: text("scopes").array().notNull().default(sql`'{read,memos:write,tasks:write}'::text[]`),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("api_tokens_hash_idx").on(t.tokenHash)],
);

/* ----------------------------------------------------------- workbench m2 */

export const goalStatusEnum = pgEnum("goal_status", [
  "active",
  "completed",
  "paused",
  "archived",
]);

export const projectStatusEnum = pgEnum("project_status", [
  "planned",
  "active",
  "on_hold",
  "completed",
  "archived",
]);

export const reviewPeriodTypeEnum = pgEnum("review_period_type", [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
]);

export interface ReviewMetricsSnapshot {
  tasksCompleted: number;
  tasksCreated: number;
  habitCheckIns: number;
  habitTargetTotal: number;
  memosCreated: number;
  docsUpdated: number;
  archiveCompleted: number;
  archiveLoggedMin: number;
  activeGoalsAvgProgress: number;
  projectsCompleted: number;
  capturedAt: string;
}

export const focusAreas = pgTable(
  "focus_areas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description"),
    color: text("color").notNull().default("#007AFF"),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("focus_areas_archived_order_idx").on(t.archived, t.sortOrder)],
);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    areaId: uuid("area_id").references(() => focusAreas.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    status: goalStatusEnum("status").notNull().default("active"),
    timeframe: text("timeframe"),
    startDate: date("start_date"),
    targetDate: date("target_date"),
    isLongTerm: boolean("is_long_term").notNull().default(false),
    progress: integer("progress").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("goals_status_area_idx").on(t.status, t.areaId),
    index("goals_target_date_idx").on(t.targetDate),
  ],
);

export const keyResults = pgTable(
  "key_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startValue: numeric("start_value", { precision: 12, scale: 2 }).notNull().default("0"),
    currentValue: numeric("current_value", { precision: 12, scale: 2 }).notNull().default("0"),
    targetValue: numeric("target_value", { precision: 12, scale: 2 }).notNull().default("100"),
    unit: text("unit").notNull().default("%"),
    weight: integer("weight").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("key_results_goal_idx").on(t.goalId, t.sortOrder)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    areaId: uuid("area_id").references(() => focusAreas.id, { onDelete: "set null" }),
    goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    status: projectStatusEnum("status").notNull().default("active"),
    color: text("color").notNull().default("#007AFF"),
    startDate: date("start_date"),
    dueDate: date("due_date"),
    isLongTerm: boolean("is_long_term").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("projects_status_order_idx").on(t.status, t.sortOrder),
    index("projects_goal_idx").on(t.goalId),
    index("projects_area_idx").on(t.areaId),
  ],
);

export const habits = pgTable(
  "habits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    areaId: uuid("area_id").references(() => focusAreas.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    frequencyType: text("frequency_type").notNull().default("daily"),
    targetPerPeriod: integer("target_per_period").notNull().default(1),
    targetDays: integer("target_days").array().notNull().default(sql`'{}'::integer[]`),
    unit: text("unit"),
    color: text("color").notNull().default("#34C759"),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("habits_archived_order_idx").on(t.archived, t.sortOrder)],
);

export const habitLogs = pgTable(
  "habit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    logDate: date("log_date").notNull(),
    count: integer("count").notNull().default(1),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("habit_logs_habit_date_idx").on(t.habitId, t.logDate),
    index("habit_logs_date_idx").on(t.logDate),
  ],
);

export const periodicReviews = pgTable(
  "periodic_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    periodType: reviewPeriodTypeEnum("period_type").notNull(),
    periodKey: text("period_key").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    title: text("title").notNull(),
    highlights: text("highlights"),
    challenges: text("challenges"),
    nextFocus: text("next_focus"),
    summaryMd: text("summary_md").notNull().default(""),
    metricsSnapshot: jsonb("metrics_snapshot").$type<ReviewMetricsSnapshot | null>(),
    rating: integer("rating"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("periodic_reviews_period_key_idx").on(t.periodType, t.periodKey),
    index("periodic_reviews_dates_idx").on(t.periodType, t.startDate),
    index("periodic_reviews_updated_idx").on(t.updatedAt),
    index("periodic_reviews_start_date_idx").on(t.startDate),
  ],
);

/* ----------------------------------------------------------- workbench m3 */

export const financeTxTypeEnum = pgEnum("finance_tx_type", [
  "expense",
  "income",
  "transfer",
]);

export const assetKindEnum = pgEnum("asset_kind", ["long_term", "short_term"]);

export const assetStatusEnum = pgEnum("asset_status", [
  "in_use",
  "idle",
  "retired",
  "sold",
]);

export const focusSessionStatusEnum = pgEnum("focus_session_status", [
  "completed",
  "aborted",
]);

export interface WorkoutExerciseEntry {
  exerciseId?: string | null;
  name: string;
  sets?: number | null;
  reps?: number | null;
  weightKg?: number | null;
  durationMin?: number | null;
  distanceKm?: number | null;
  note?: string | null;
}

export const financeTransactions = pgTable(
  "finance_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    txType: financeTxTypeEnum("tx_type").notNull().default("expense"),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("CNY"),
    category: text("category").notNull().default("其他"),
    accountName: text("account_name").notNull().default("默认账户"),
    counterparty: text("counterparty"),
    note: text("note"),
    occurredOn: date("occurred_on").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    source: text("source").notNull().default("manual"),
    importHash: text("import_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("finance_tx_import_hash_idx").on(t.importHash),
    index("finance_tx_date_type_idx").on(t.occurredOn, t.txType),
    index("finance_tx_category_idx").on(t.category),
  ],
);

export const financeBudgets = pgTable(
  "finance_budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    periodKey: text("period_key").notNull(),
    category: text("category").notNull(),
    limitCents: integer("limit_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("finance_budgets_period_cat_idx").on(t.periodKey, t.category)],
);

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("long_term"),
    status: text("status").notNull().default("in_use"),
    category: text("category").notNull().default("数码硬件"),
    brand: text("brand"),
    purchasePriceCents: integer("purchase_price_cents").notNull(),
    resalePriceCents: integer("resale_price_cents"),
    purchaseDate: date("purchase_date").notNull(),
    retiredDate: date("retired_date"),
    warrantyUntil: date("warranty_until"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("assets_status_kind_idx").on(t.status, t.kind),
    index("assets_purchase_date_idx").on(t.purchaseDate),
  ],
);

export const bodyMetrics = pgTable(
  "body_metrics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recordedOn: date("recorded_on").notNull(),
    weightKg: numeric("weight_kg", { precision: 5, scale: 2 }),
    bodyFatPct: numeric("body_fat_pct", { precision: 4, scale: 1 }),
    sleepHours: numeric("sleep_hours", { precision: 4, scale: 1 }),
    restingHr: integer("resting_hr"),
    steps: integer("steps"),
    waterMl: integer("water_ml"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("body_metrics_date_idx").on(t.recordedOn)],
);

export const exerciseLibrary = pgTable(
  "exercise_library",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: text("category").notNull().default("力量"),
    muscleGroup: text("muscle_group"),
    defaultUnit: text("default_unit").notNull().default("次"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("exercise_library_name_idx").on(t.name)],
);

export const workoutLogs = pgTable(
  "workout_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutDate: date("workout_date").notNull(),
    title: text("title").notNull(),
    durationMin: integer("duration_min").notNull().default(30),
    calories: integer("calories"),
    exercises: jsonb("exercises").$type<WorkoutExerciseEntry[]>().notNull().default(sql`'[]'::jsonb`),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("workout_logs_date_idx").on(t.workoutDate)],
);

export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull().default("专注番茄"),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    plannedMin: integer("planned_min").notNull().default(25),
    durationMin: integer("duration_min").notNull(),
    status: focusSessionStatusEnum("status").notNull().default("completed"),
    coinsEarned: integer("coins_earned").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("focus_sessions_started_idx").on(t.startedAt)],
);

export const shopRewards = pgTable(
  "shop_rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    costCoins: integer("cost_coins").notNull(),
    stock: integer("stock"),
    redeemedCount: integer("redeemed_count").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("shop_rewards_archived_idx").on(t.archived)],
);

export const coinLedger = pgTable(
  "coin_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    delta: integer("delta").notNull(),
    reason: text("reason").notNull(),
    sourceType: text("source_type").notNull().default("manual"),
    sourceId: uuid("source_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("coin_ledger_created_idx").on(t.createdAt),
    index("coin_ledger_source_created_idx").on(t.sourceType, t.createdAt),
  ],
);

export interface FocusVideoStreamVariant {
  key: string;
  label: string;
  height: number;
  bandwidth?: number | null;
  videoUrl: string;
  audioUrl: string | null;
  backupVideoUrls?: string[];
  backupAudioUrls?: string[];
}

export const focusVideoBackgrounds = pgTable(
  "focus_video_backgrounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    presetKey: text("preset_key"),
    isPreset: boolean("is_preset").notNull().default(false),
    platform: text("platform").notNull(),
    canonicalKey: text("canonical_key").notNull(),
    sourceUrl: text("source_url").notNull(),
    rawInput: text("raw_input"),
    title: text("title").notNull(),
    author: text("author"),
    coverUrl: text("cover_url"),
    durationSec: integer("duration_sec"),
    videoStreamUrl: text("video_stream_url"),
    audioStreamUrl: text("audio_stream_url"),
    streamVariants: jsonb("stream_variants").$type<FocusVideoStreamVariant[] | null>(),
    streamQuality: text("stream_quality"),
    streamExpiresAt: timestamp("stream_expires_at", { withTimezone: true }),
    lastParsedAt: timestamp("last_parsed_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("focus_video_bg_preset_key_idx").on(t.presetKey),
    uniqueIndex("focus_video_bg_preset_canonical_idx").on(t.isPreset, t.canonicalKey),
    index("focus_video_bg_created_idx").on(t.isPreset, t.createdAt),
  ],
);

/* ---------------------------------------------------------------- types  */

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type Entry = typeof entries.$inferSelect;
export type NewEntry = typeof entries.$inferInsert;
export type LogEntry = typeof logs.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Collection = typeof collections.$inferSelect;
export type SyncRun = typeof syncRuns.$inferSelect;
export type MediaType = (typeof mediaTypeEnum.enumValues)[number];
export type EntryStatus = (typeof entryStatusEnum.enumValues)[number];
export type ProviderId = (typeof providerEnum.enumValues)[number];

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type TaskSubtask = typeof taskSubtasks.$inferSelect;
export type Memo = typeof memos.$inferSelect;
export type NewMemo = typeof memos.$inferInsert;
export type MemoRelation = typeof memoRelations.$inferSelect;
export type DocumentFolder = typeof documentFolders.$inferSelect;
export type NewDocumentFolder = typeof documentFolders.$inferInsert;
export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
export type Attachment = typeof attachments.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;
export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];

export type FocusArea = typeof focusAreas.$inferSelect;
export type NewFocusArea = typeof focusAreas.$inferInsert;
export type Goal = typeof goals.$inferSelect;
export type NewGoal = typeof goals.$inferInsert;
export type KeyResult = typeof keyResults.$inferSelect;
export type NewKeyResult = typeof keyResults.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type Habit = typeof habits.$inferSelect;
export type NewHabit = typeof habits.$inferInsert;
export type HabitLog = typeof habitLogs.$inferSelect;
export type PeriodicReview = typeof periodicReviews.$inferSelect;
export type NewPeriodicReview = typeof periodicReviews.$inferInsert;
export type GoalStatus = (typeof goalStatusEnum.enumValues)[number];
export type ProjectStatus = (typeof projectStatusEnum.enumValues)[number];
export type ReviewPeriodType = (typeof reviewPeriodTypeEnum.enumValues)[number];

export type FinanceTransaction = typeof financeTransactions.$inferSelect;
export type NewFinanceTransaction = typeof financeTransactions.$inferInsert;
export type FinanceBudget = typeof financeBudgets.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type NewAsset = typeof assets.$inferInsert;
export type BodyMetric = typeof bodyMetrics.$inferSelect;
export type ExerciseItem = typeof exerciseLibrary.$inferSelect;
export type WorkoutLog = typeof workoutLogs.$inferSelect;
export type FocusSession = typeof focusSessions.$inferSelect;
export type ShopReward = typeof shopRewards.$inferSelect;
export type CoinLedgerEntry = typeof coinLedger.$inferSelect;
export type FocusVideoBackground = typeof focusVideoBackgrounds.$inferSelect;
export type FinanceTxType = (typeof financeTxTypeEnum.enumValues)[number];
export type AssetKind = string;
export type AssetStatus = string;
export type FocusSessionStatus = (typeof focusSessionStatusEnum.enumValues)[number];
