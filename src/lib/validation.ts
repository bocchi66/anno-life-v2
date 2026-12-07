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
