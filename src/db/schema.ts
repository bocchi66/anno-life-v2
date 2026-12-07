import {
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

export const persons = pgTable("persons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  originalName: text("original_name"),
  imageUrl: text("image_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
  (t) => [index("reviews_entry_idx").on(t.entryId)],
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
  (t) => [primaryKey({ columns: [t.collectionId, t.entryId] })],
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
