import { cache } from "react";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Entry, EntryStatus, Item, MediaType, NewEntry, ProviderId } from "@/db/schema";
import { invalidateArchiveCaches } from "@/lib/perf-cache";
import type { NormalizedItem } from "@/providers/types";

const withRequestCache = <T extends (...args: never[]) => unknown>(fn: T): T =>
  typeof cache === "function" ? cache(fn) : fn;
import { getProvider } from "@/providers";
import { yearOfDate } from "@/providers/http";

export interface ItemBundle {
  item: Item;
  gameDetail?: typeof schema.gameDetails.$inferSelect;
  videoDetail?: typeof schema.videoDetails.$inferSelect;
  bookDetail?: typeof schema.bookDetails.$inferSelect;
  externalIds: Array<typeof schema.externalIds.$inferSelect>;
  people: Array<typeof schema.persons.$inferSelect & { role: string; character: string | null }>;
}

export async function findItemByExternal(provider: ProviderId, externalId: string) {
  const db = await getDb();
  const rows = await db
    .select({ itemId: schema.externalIds.itemId })
    .from(schema.externalIds)
    .where(and(eq(schema.externalIds.provider, provider), eq(schema.externalIds.externalId, externalId)))
    .limit(1);
  return rows[0]?.itemId ?? null;
}

export const getItemBundle = withRequestCache(async (itemId: string): Promise<ItemBundle | null> => {
  const db = await getDb();
  const items = await db.select().from(schema.items).where(eq(schema.items.id, itemId)).limit(1);
  const item = items[0];
  if (!item) return null;

  const [gameRows, videoRows, bookRows, externalRows, peopleRows] = await Promise.all([
    db.select().from(schema.gameDetails).where(eq(schema.gameDetails.itemId, itemId)).limit(1),
    db.select().from(schema.videoDetails).where(eq(schema.videoDetails.itemId, itemId)).limit(1),
    db.select().from(schema.bookDetails).where(eq(schema.bookDetails.itemId, itemId)).limit(1),
    db.select().from(schema.externalIds).where(eq(schema.externalIds.itemId, itemId)),
    db
      .select({
        person: schema.persons,
        role: schema.itemPersons.role,
        character: schema.itemPersons.character,
        ordering: schema.itemPersons.ordering,
      })
      .from(schema.itemPersons)
      .innerJoin(schema.persons, eq(schema.persons.id, schema.itemPersons.personId))
      .where(eq(schema.itemPersons.itemId, itemId))
      .orderBy(asc(schema.itemPersons.ordering)),
  ]);

  return {
    item,
    gameDetail: gameRows[0],
    videoDetail: videoRows[0],
    bookDetail: bookRows[0],
    externalIds: externalRows,
    people: peopleRows.map((row) => ({ ...row.person, role: row.role, character: row.character })),
  };
});

async function insertPeople(
  itemId: string,
  people: NonNullable<NormalizedItem["people"]>,
  dbArg?: DB,
): Promise<void> {
  const db = dbArg ?? (await getDb());
  const seen = new Set<string>();
  let ordering = 0;
  for (const person of people.slice(0, 24)) {
    const name = person.name?.trim();
    if (!name) continue;
    const key = `${name}:${person.role}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const existing = await db
      .select()
      .from(schema.persons)
      .where(eq(schema.persons.name, name))
      .limit(1);

    let personId = existing[0]?.id;
    if (!personId) {
      const inserted = await db
        .insert(schema.persons)
        .values({ name, imageUrl: person.imageUrl })
        .returning({ id: schema.persons.id });
      personId = inserted[0].id;
    }
    await db.insert(schema.itemPersons).values({
      itemId,
      personId,
      role: person.role,
      character: person.character,
      ordering: ordering++,
    });
  }
}

export interface CreateItemOptions {
  status?: EntryStatus;
  entry?: Partial<Omit<NewEntry, "id" | "itemId">>;
  withEntry?: boolean;
}

export async function createItemFromMetadata(
  meta: NormalizedItem,
  options: CreateItemOptions = {},
): Promise<{ item: Item; entry: Entry | null; created: boolean }> {
  const db = await getDb();

  const existingId = await findItemByExternal(meta.provider, meta.externalId);
  if (existingId) {
    const existing = await db.select().from(schema.items).where(eq(schema.items.id, existingId)).limit(1);
    const entries = await db
      .select()
      .from(schema.entries)
      .where(eq(schema.entries.itemId, existingId))
      .limit(1);
    if (existing[0]) return { item: existing[0], entry: entries[0] ?? null, created: false };
  }

  const releaseDate = meta.releaseDate ?? null;
  const year = meta.year ?? yearOfDate(releaseDate) ?? null;
  const isMovieType = meta.type === "movie" || meta.type === "anime_movie";
  const reportedEpisodes = meta.details?.video?.episodesCount ?? null;
  const episodesCount = isMovieType
    ? reportedEpisodes && reportedEpisodes > 0
      ? reportedEpisodes
      : 1
    : reportedEpisodes;

  const createdBundle = await db.transaction(async (tx) => {
    const txDb = tx as unknown as DB;
    const inserted = await tx
      .insert(schema.items)
      .values({
        type: meta.type,
        title: meta.title,
        originalTitle: meta.originalTitle ?? null,
        aliases: meta.aliases?.filter(Boolean) ?? [],
        coverUrl: meta.coverUrl ?? null,
        backdropUrl: meta.backdropUrl ?? null,
        summary: meta.summary ?? null,
        releaseDate,
        year,
        genres: meta.genres?.filter(Boolean) ?? [],
        countries: meta.countries?.filter(Boolean) ?? [],
        languages: meta.languages?.filter(Boolean) ?? [],
        externalRating: meta.externalRating ?? null,
        metadata: {
          ...((meta.metadata as Record<string, unknown>) ?? {}),
          ...(meta.details?.episodes ? { episodes: meta.details.episodes } : {}),
        },
        metadataUpdatedAt: new Date(),
      })
      .returning();

    const item = inserted[0];

    if (meta.details?.game) {
      await tx.insert(schema.gameDetails).values({
        itemId: item.id,
        platforms: meta.details.game.platforms ?? [],
        developers: meta.details.game.developers ?? [],
        publishers: meta.details.game.publishers ?? [],
        steamAppid: meta.details.game.steamAppid ?? (meta.provider === "steam" ? Number(meta.externalId) : null),
        achievementsTotal: meta.details.game.achievementsTotal ?? null,
        hltbMainHours: meta.details.game.hltbMainHours ? String(meta.details.game.hltbMainHours) : null,
      });
    }
    if (meta.details?.video) {
      await tx.insert(schema.videoDetails).values({
        itemId: item.id,
        runtimeMin: meta.details.video.runtimeMin ?? null,
        seasonsCount: meta.details.video.seasonsCount ?? null,
        episodesCount,
        status: isMovieType ? "完结" : meta.details.video.status ?? null,
        studio: meta.details.video.studio ?? [],
        network: meta.details.video.network ?? [],
        seasonYear: meta.details.video.seasonYear ?? year,
        season: meta.details.video.season ?? null,
      });
    }
    if (meta.details?.book) {
      await tx.insert(schema.bookDetails).values({
        itemId: item.id,
        isbn10: meta.details.book.isbn10 ?? null,
        isbn13: meta.details.book.isbn13 ?? null,
        publisher: meta.details.book.publisher ?? null,
        pageCount: meta.details.book.pageCount ?? null,
        format: meta.details.book.format ?? null,
        series: meta.details.book.series ?? null,
        seriesIndex: meta.details.book.seriesIndex ? String(meta.details.book.seriesIndex) : null,
      });
    }

    const externalRows: Array<{ itemId: string; provider: ProviderId; externalId: string; url?: string }> = [
      { itemId: item.id, provider: meta.provider, externalId: meta.externalId, url: meta.url },
    ];
    const imdbId = (meta.metadata as Record<string, unknown> | undefined)?.imdbId;
    if (typeof imdbId === "string" && imdbId) {
      externalRows.push({ itemId: item.id, provider: "imdb", externalId: imdbId });
    }
    if (meta.details?.game?.steamAppid && meta.provider !== "steam") {
      externalRows.push({
        itemId: item.id,
        provider: "steam",
        externalId: String(meta.details.game.steamAppid),
      });
    }
    for (const row of externalRows) {
      await tx
        .insert(schema.externalIds)
        .values(row)
        .onConflictDoNothing();
    }

    if (meta.people?.length) await insertPeople(item.id, meta.people, txDb);

    let entry: Entry | null = null;
    if (options.withEntry !== false) {
      const defaultStatus: EntryStatus = options.status ?? "planned";
      const insertedEntry = await tx
        .insert(schema.entries)
        .values({
          itemId: item.id,
          status: defaultStatus,
          progressTotal:
            meta.type === "game"
              ? meta.details?.game?.achievementsTotal ?? null
              : episodesCount ?? meta.details?.book?.pageCount ?? null,
          ...options.entry,
          source: options.entry?.source ?? "manual",
        })
        .returning();
      entry = insertedEntry[0] ?? null;
    }

    return { item, entry, created: true };
  });
  invalidateArchiveCaches(db);
  return createdBundle;
}

const REFRESH_PRIMARY_PROVIDERS = new Set<ProviderId>([
  "tmdb",
  "bangumi",
  "steam",
  "igdb",
  "openlibrary",
  "googlebooks",
  "anilist",
]);

/** Order external IDs for metadata refresh; anime prefers TMDB then Bangumi. */
export function orderRefreshCandidates<T extends { provider: ProviderId; externalId: string }>(
  type: MediaType,
  externalIds: T[],
): T[] {
  if (!externalIds.length) return [];
  const primary = externalIds.find((e) => REFRESH_PRIMARY_PROVIDERS.has(e.provider)) ?? externalIds[0];
  const isAnimeType = type === "anime_series" || type === "anime_movie";
  if (!isAnimeType) return [primary];
  return [
    ...externalIds.filter((item) => item.provider === "tmdb"),
    ...externalIds.filter((item) => item.provider === "bangumi"),
    ...externalIds.filter((item) => item.provider !== "tmdb" && item.provider !== "bangumi"),
  ];
}

/** Resolve TMDB sourceType ("movie" | "tv") for documentary metadata refresh. */
export function resolveDocumentarySourceType(
  type: MediaType,
  provider: ProviderId,
  metadata?: { tmdbMediaType?: string; tmdbUrl?: string } | null,
): "movie" | "tv" | undefined {
  if (type !== "documentary" || provider !== "tmdb" || !metadata) return undefined;
  if (metadata.tmdbMediaType === "tv" || metadata.tmdbUrl?.includes("/tv/")) return "tv";
  if (metadata.tmdbMediaType === "movie" || metadata.tmdbUrl?.includes("/movie/")) return "movie";
  return undefined;
}

export async function refreshItemMetadata(itemId: string): Promise<ItemBundle | null> {
  const db = await getDb();
  const bundle = await getItemBundle(itemId);
  if (!bundle) return null;

  const candidates = orderRefreshCandidates(bundle.item.type, bundle.externalIds);
  if (!candidates.length) return bundle;

  const itemMeta = (bundle.item.metadata ?? {}) as {
    tmdbMediaType?: string;
    tmdbUrl?: string;
  };

  let meta: NormalizedItem | null = null;
  let lastError: unknown;
  for (const candidate of candidates) {
    const provider = getProvider(candidate.provider);
    if (!provider) continue;
    try {
      meta = await provider.getDetail(
        candidate.externalId,
        bundle.item.type,
        resolveDocumentarySourceType(bundle.item.type, candidate.provider, itemMeta),
      );
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!meta) {
    if (lastError) throw lastError;
    return bundle;
  }

  await db
    .update(schema.items)
    .set({
      title: meta.title,
      originalTitle: meta.originalTitle ?? bundle.item.originalTitle,
      aliases: meta.aliases?.length ? meta.aliases : bundle.item.aliases,
      coverUrl: meta.coverUrl ?? bundle.item.coverUrl,
      backdropUrl: meta.backdropUrl ?? bundle.item.backdropUrl,
      summary: meta.summary ?? bundle.item.summary,
      releaseDate: meta.releaseDate ?? bundle.item.releaseDate,
      year: meta.year ?? bundle.item.year,
      genres: meta.genres?.length ? meta.genres : bundle.item.genres,
      countries: meta.countries?.length ? meta.countries : bundle.item.countries,
      languages: meta.languages?.length ? meta.languages : bundle.item.languages,
      externalRating: meta.externalRating ?? bundle.item.externalRating,
      metadata: { ...(bundle.item.metadata ?? {}), ...(meta.metadata ?? {}) },
      metadataUpdatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.items.id, itemId));

  if (meta.details?.video && bundle.videoDetail) {
    const isMovieType = bundle.item.type === "movie" || bundle.item.type === "anime_movie";
    await db
      .update(schema.videoDetails)
      .set({
        runtimeMin: meta.details.video.runtimeMin ?? bundle.videoDetail.runtimeMin,
        seasonsCount: meta.details.video.seasonsCount ?? bundle.videoDetail.seasonsCount,
        episodesCount: meta.details.video.episodesCount ?? bundle.videoDetail.episodesCount,
        status: isMovieType ? "完结" : meta.details.video.status ?? bundle.videoDetail.status,
        studio: meta.details.video.studio ?? bundle.videoDetail.studio,
        network: meta.details.video.network ?? bundle.videoDetail.network,
        seasonYear: meta.details.video.seasonYear ?? bundle.videoDetail.seasonYear,
        season: meta.details.video.season ?? bundle.videoDetail.season,
      })
      .where(eq(schema.videoDetails.itemId, itemId));
  }
  if (meta.details?.game && bundle.gameDetail) {
    await db
      .update(schema.gameDetails)
      .set({
        platforms: meta.details.game.platforms ?? bundle.gameDetail.platforms,
        developers: meta.details.game.developers ?? bundle.gameDetail.developers,
        publishers: meta.details.game.publishers ?? bundle.gameDetail.publishers,
      })
      .where(eq(schema.gameDetails.itemId, itemId));
  }
  if (meta.details?.book && bundle.bookDetail) {
    await db
      .update(schema.bookDetails)
      .set({
        isbn10: meta.details.book.isbn10 ?? bundle.bookDetail.isbn10,
        isbn13: meta.details.book.isbn13 ?? bundle.bookDetail.isbn13,
        publisher: meta.details.book.publisher ?? bundle.bookDetail.publisher,
        pageCount: meta.details.book.pageCount ?? bundle.bookDetail.pageCount,
        format: meta.details.book.format ?? bundle.bookDetail.format,
      })
      .where(eq(schema.bookDetails.itemId, itemId));
  }

  invalidateArchiveCaches(db);
  return getItemBundle(itemId);
}

export async function linkExternalId(
  itemId: string,
  provider: ProviderId,
  externalId: string,
): Promise<void> {
  const db = await getDb();
  await db
    .insert(schema.externalIds)
    .values({ itemId, provider, externalId })
    .onConflictDoNothing();
}

export async function countItemsByType(type: MediaType): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(schema.items)
    .where(eq(schema.items.type, type));
  return rows[0]?.value ?? 0;
}

export async function getExistingExternalKeys(keys: Array<{ provider: string; externalId: string }>) {
  if (!keys.length) return new Set<string>();
  const db = await getDb();
  const providers = [...new Set(keys.map((k) => k.provider))] as ProviderId[];
  const rows = await db
    .select({ provider: schema.externalIds.provider, externalId: schema.externalIds.externalId })
    .from(schema.externalIds)
    .where(inArray(schema.externalIds.provider, providers));
  const existing = new Set(rows.map((r) => `${r.provider}:${r.externalId}`));
  return new Set(keys.map((k) => `${k.provider}:${k.externalId}`).filter((k) => existing.has(k)));
}

export async function recentItems(limit = 6) {
  const db = await getDb();
  return db.select().from(schema.items).orderBy(desc(schema.items.createdAt)).limit(limit);
}
