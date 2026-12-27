import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { EntryStatus, MediaType, SyncRun } from "@/db/schema";
import { getProviderCredentials, setSettings } from "@/lib/settings";
import { fetchAchievements, fetchOwnedGames, resolveSteamId, steamCover } from "@/providers/steam";
import { fetchJson, ProviderError, toISODate, yearOfDate } from "@/providers/http";
import { getProvider } from "@/providers";
import { refreshItemMetadata } from "@/lib/items";
import { invalidateArchiveCaches } from "@/lib/perf-cache";

const globalForJobs = globalThis as unknown as { __runningJobs?: Set<string> };
const runningJobs = (globalForJobs.__runningJobs ??= new Set<string>());

export async function createSyncRun(kind: string): Promise<SyncRun> {
  const db = await getDb();
  const rows = await db
    .insert(schema.syncRuns)
    .values({ kind, status: "queued", startedAt: new Date() })
    .returning();
  return rows[0];
}

export async function updateSyncRun(
  id: string,
  patch: Partial<typeof schema.syncRuns.$inferInsert>,
): Promise<void> {
  const db = await getDb();
  await db.update(schema.syncRuns).set(patch).where(eq(schema.syncRuns.id, id));
}

export function launch(runId: string, task: () => Promise<void>): void {
  runningJobs.add(runId);
  void task()
    .catch(async (error) => {
      console.error("[job]", runId, error);
      await updateSyncRun(runId, {
        status: "failed",
        finishedAt: new Date(),
        error: error instanceof Error ? error.message : String(error),
      }).catch(() => undefined);
    })
    .finally(() => runningJobs.delete(runId));
}

export function isJobRunning(runId: string) {
  return runningJobs.has(runId);
}

/* ------------------------------------------------------------- steam import */

async function ensureSteamItem(
  appid: number,
  title: string,
): Promise<{
  itemId: string;
  entry: { id: string; platform: string | null; totalTimeMin: number | null } | null;
}> {
  const db = await getDb();
  const existing = await db
    .select({ itemId: schema.externalIds.itemId })
    .from(schema.externalIds)
    .where(and(eq(schema.externalIds.provider, "steam"), eq(schema.externalIds.externalId, String(appid))))
    .limit(1);
  if (existing[0]) {
    const entry = await db
      .select({
        id: schema.entries.id,
        platform: schema.entries.platform,
        totalTimeMin: schema.entries.totalTimeMin,
      })
      .from(schema.entries)
      .where(eq(schema.entries.itemId, existing[0].itemId))
      .limit(1);
    return { itemId: existing[0].itemId, entry: entry[0] ?? null };
  }

  const itemId = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(schema.items)
      .values({
        type: "game",
        title,
        coverUrl: steamCover(appid),
        metadata: { steamAppid: appid },
        metadataUpdatedAt: new Date(),
      })
      .returning({ id: schema.items.id });

    const createdItemId = inserted[0].id;
    await tx.insert(schema.gameDetails).values({ itemId: createdItemId, platforms: ["Steam"], steamAppid: appid });
    await tx
      .insert(schema.externalIds)
      .values({
        itemId: createdItemId,
        provider: "steam",
        externalId: String(appid),
        url: `https://store.steampowered.com/app/${appid}`,
      })
      .onConflictDoNothing();
    return createdItemId;
  });

  return { itemId, entry: null };
}

export interface SteamImportOptions {
  skipNoPlaytime?: boolean;
  staleDays?: number;
  maxAchievementChecks?: number;
  preserveManualFields?: boolean;
}

export async function runSteamImport(runId: string, options: SteamImportOptions = {}): Promise<void> {
  const db = await getDb();
  const creds = await getProviderCredentials();
  if (!creds.steamApiKey) throw new Error("未配置 Steam API Key");
  const accounts = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "steam"))
    .limit(1);
  const steamId = accounts[0]?.externalUserId || creds.steamId;
  if (!steamId) throw new Error("尚未关联 Steam 账号");

  await updateSyncRun(runId, { status: "running", log: "正在获取游戏列表…" });
  const games = await fetchOwnedGames(steamId, creds.steamApiKey);
  const total = games.length;
  let created = 0;
  let updated = 0;
  let failed = 0;
  let achievementChecks = 0;
  const maxAchievementChecks = options.maxAchievementChecks ?? 15;

  for (let index = 0; index < games.length; index += 1) {
    const game = games[index];
    try {
      if (options.skipNoPlaytime && game.playtime_forever === 0) continue;
      const { itemId, entry } = await ensureSteamItem(game.appid, game.name);

      let achievements: { total: number; unlocked: number } | null = null;
      if (entry && game.playtime_forever > 0 && achievementChecks < maxAchievementChecks) {
        achievementChecks += 1;
        achievements = await fetchAchievements(steamId, creds.steamApiKey, game.appid);
      }

      if (entry) {
        const nextTotalMin = options.preserveManualFields
          ? Math.max(entry.totalTimeMin ?? 0, game.playtime_forever)
          : game.playtime_forever;
        await db
          .update(schema.entries)
          .set({
            totalTimeMin: nextTotalMin,
            ...(entry.platform ? {} : { platform: "Steam" }),
            updatedAt: new Date(),
          })
          .where(eq(schema.entries.id, entry.id));
        if (achievements) {
          await db
            .update(schema.gameDetails)
            .set({
              achievementsTotal: achievements.total,
              achievementsUnlocked: achievements.unlocked,
            })
            .where(eq(schema.gameDetails.itemId, itemId));
        }
        updated += 1;
      } else {
        await db.insert(schema.entries).values({
          itemId,
          status: game.playtime_forever > 0 ? "in_progress" : "planned",
          totalTimeMin: game.playtime_forever,
          startedAt: game.playtime_forever > 0 ? new Date((game.rtime_last_played || Date.now() / 1000) * 1000).toISOString().slice(0, 10) : null,
          platform: "Steam",
          source: "steam_import",
        });
        if (achievements) {
          await db
            .update(schema.gameDetails)
            .set({
              achievementsTotal: achievements.total,
              achievementsUnlocked: achievements.unlocked,
            })
            .where(eq(schema.gameDetails.itemId, itemId));
        }
        created += 1;
      }
    } catch (error) {
      failed += 1;
      console.error("[steam.import]", game.name, error);
    }

    if (index % 10 === 0 || index === total - 1) {
      await updateSyncRun(runId, {
        log: `已处理 ${index + 1}/${total}：新增 ${created}，更新 ${updated}，失败 ${failed}`,
        stats: { total, created, updated, failed },
      });
    }
  }

  await db
    .update(schema.linkedAccounts)
    .set({ lastSyncedAt: new Date() })
    .where(eq(schema.linkedAccounts.provider, "steam"));

  invalidateArchiveCaches(db);
  await updateSyncRun(runId, {
    status: failed > 0 ? "partial" : "success",
    finishedAt: new Date(),
    stats: { total, created, updated, failed },
    log: `导入完成：新增 ${created}，更新 ${updated}，失败 ${failed}`,
  });
}

/** Daily sync: only refresh playtime / achievements, never touches status, rating, or manual platform/longer hours. */
export async function runSteamSync(runId: string): Promise<void> {
  await runSteamImport(runId, {
    skipNoPlaytime: false,
    maxAchievementChecks: 25,
    preserveManualFields: true,
  });
}

/* ----------------------------------------------------------- bangumi import */

const BGM_STATUS: Record<number, EntryStatus> = {
  1: "planned",
  2: "completed",
  3: "in_progress",
  4: "on_hold",
  5: "dropped",
};

interface BgmCollection {
  subject_id: number;
  subject_type: number;
  rate: number;
  type: number;
  ep_status?: number;
  vol_status?: number;
  updated_at?: string;
  subject?: {
    id: number;
    name: string;
    name_cn?: string;
    date?: string;
    platform?: string;
    eps?: number;
    images?: { large?: string; common?: string };
    rating?: { score?: number };
  };
}

export async function runBangumiImport(runId: string, username: string): Promise<void> {
  const db = await getDb();
  const creds = await getProviderCredentials();
  const ua = creds.bangumiUserAgent;

  let offset = 0;
  const limit = 50;
  let created = 0;
  let updated = 0;
  let failed = 0;
  let total = 0;

  await updateSyncRun(runId, { status: "running", log: `正在读取 ${username} 的 Bangumi 收藏…` });

  for (;;) {
    const pageUrl = `https://api.bgm.tv/v0/users/${encodeURIComponent(username)}/collections?subject_type=2&limit=${limit}&offset=${offset}`;
    let payload: { data?: BgmCollection[]; total?: number };
    try {
      payload = await fetchJson<{ data?: BgmCollection[]; total?: number }>(pageUrl, {
        headers: { "User-Agent": ua, accept: "application/json" },
        provider: "bangumi",
        timeoutMs: 20_000,
        retries: 2,
      });
    } catch (error) {
      if (error instanceof ProviderError && error.status === 404) {
        throw new Error("未找到该 Bangumi 用户（请确认用户名）");
      }
      throw error;
    }
    const rows = payload.data ?? [];
    total = payload.total ?? total;
    if (!rows.length) break;

    for (const row of rows) {
      try {
        const subject = row.subject;
        const type: MediaType = subject?.platform === "剧场版" ? "anime_movie" : "anime_series";
        const existing = await db
          .select({ itemId: schema.externalIds.itemId })
          .from(schema.externalIds)
          .where(
            and(
              eq(schema.externalIds.provider, "bangumi"),
              eq(schema.externalIds.externalId, String(row.subject_id)),
            ),
          )
          .limit(1);

        if (existing[0]) {
          const entries = await db
            .select()
            .from(schema.entries)
            .where(eq(schema.entries.itemId, existing[0].itemId))
            .limit(1);
          if (entries[0]) {
            await db
              .update(schema.entries)
              .set({
                progress: row.ep_status ?? entries[0].progress,
                rating: row.rate ? String(row.rate) : entries[0].rating,
                updatedAt: new Date(),
              })
              .where(eq(schema.entries.id, entries[0].id));
            updated += 1;
          }
          continue;
        }

        const releaseDate = toISODate(subject?.date) ?? null;
        const year = yearOfDate(subject?.date) ?? null;
        await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(schema.items)
            .values({
              type,
              title: subject?.name_cn || subject?.name || `Bangumi #${row.subject_id}`,
              originalTitle: subject?.name_cn ? subject?.name : undefined,
              coverUrl: subject?.images?.large || subject?.images?.common,
              releaseDate,
              year,
              externalRating: row.rate ? { bangumi: row.rate } : null,
              metadata: { bgmUrl: `https://bgm.tv/subject/${row.subject_id}`, platform: subject?.platform },
              metadataUpdatedAt: new Date(),
            })
            .returning({ id: schema.items.id });

          const itemId = inserted[0].id;
          await tx.insert(schema.videoDetails).values({
            itemId,
            episodesCount: subject?.eps ?? null,
            seasonsCount: 1,
            seasonYear: year,
            season: releaseDate?.slice(0, 7) ?? null,
          });
          await tx
            .insert(schema.externalIds)
            .values({ itemId, provider: "bangumi", externalId: String(row.subject_id) })
            .onConflictDoNothing();
          await tx.insert(schema.entries).values({
            itemId,
            status: BGM_STATUS[row.type] ?? "planned",
            progress: row.ep_status ?? null,
            progressTotal: subject?.eps ?? null,
            rating: row.rate ? String(row.rate) : null,
            source: "bangumi_import",
            finishedAt: row.type === 2 ? (toISODate(row.updated_at) ?? null) : null,
          });
        });
        created += 1;
      } catch (error) {
        failed += 1;
        console.error("[bangumi.import]", row.subject_id, error);
      }
    }

    offset += rows.length;
    await updateSyncRun(runId, {
      stats: { total, created, updated, failed, offset },
      log: `已处理 ${offset}/${total || "?"}：新增 ${created}，更新 ${updated}，失败 ${failed}`,
    });
    if (offset >= (total || offset + rows.length)) break;
  }

  await db
    .insert(schema.linkedAccounts)
    .values({ provider: "bangumi", externalUserId: username, displayName: username, lastSyncedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.linkedAccounts.provider,
      set: { externalUserId: username, displayName: username, lastSyncedAt: new Date() },
    });

  invalidateArchiveCaches(db);
  await updateSyncRun(runId, {
    status: failed > 0 ? "partial" : "success",
    finishedAt: new Date(),
    stats: { total, created, updated, failed },
    log: `导入完成：新增 ${created}，更新 ${updated}，失败 ${failed}`,
  });
}

/* -------------------------------------------------------- metadata refresh */

export async function runMetadataRefreshForItems(runId: string, itemIds: string[]): Promise<void> {
  const total = itemIds.length;
  let refreshed = 0;
  let failed = 0;
  await updateSyncRun(runId, {
    status: "running",
    log: `正在刷新 ${total} 个条目的元数据…`,
    stats: { total, refreshed, failed },
  });

  for (let index = 0; index < itemIds.length; index += 1) {
    try {
      const bundle = await refreshItemMetadata(itemIds[index]);
      if (bundle) refreshed += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      console.error("[metadata.bulk_refresh]", itemIds[index], error);
    }
    if (index % 5 === 0 || index === total - 1) {
      await updateSyncRun(runId, {
        stats: { total, refreshed, failed },
        log: `已刷新 ${refreshed + failed}/${total}：成功 ${refreshed}，失败 ${failed}`,
      });
    }
  }

  await updateSyncRun(runId, {
    status: failed > 0 ? "partial" : "success",
    finishedAt: new Date(),
    stats: { total, refreshed, failed },
    log: `刷新完成：成功 ${refreshed}，失败 ${failed}`,
  });
}

export async function runMetadataRefresh(runId: string): Promise<void> {
  const db = await getDb();
  await updateSyncRun(runId, { status: "running", log: "查找需要刷新的连载条目…" });

  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ itemId: schema.items.id })
    .from(schema.items)
    .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
    .where(
      and(
        inArray(schema.items.type, ["tv", "anime_series"]),
        inArray(schema.entries.status, ["in_progress", "planned"]),
        sql`(${schema.items.metadataUpdatedAt} IS NULL OR ${schema.items.metadataUpdatedAt} < ${cutoff})`,
      ),
    )
    .limit(20);

  let refreshed = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await refreshItemMetadata(row.itemId);
      refreshed += 1;
    } catch (error) {
      failed += 1;
      console.error("[metadata.refresh]", row.itemId, error);
    }
    await updateSyncRun(runId, {
      stats: { total: rows.length, refreshed, failed },
      log: `已刷新 ${refreshed}/${rows.length}`,
    });
  }

  await setSettings({ "sync.lastMetadataRefresh": new Date().toISOString() });
  await updateSyncRun(runId, {
    status: failed > 0 ? "partial" : "success",
    finishedAt: new Date(),
    stats: { total: rows.length, refreshed, failed },
    log: `刷新完成：${refreshed} 个条目，失败 ${failed}`,
  });
}

/* ------------------------------------------------------- steam account link */

export async function linkSteamAccount(steamIdOrUrl: string) {
  const creds = await getProviderCredentials();
  if (!creds.steamApiKey) throw new Error("请先在设置页填写 Steam Web API Key");
  const player = await resolveSteamId(steamIdOrUrl, creds.steamApiKey);
  const db = await getDb();
  await db
    .insert(schema.linkedAccounts)
    .values({
      provider: "steam",
      externalUserId: player.steamid,
      displayName: player.personaname,
      avatarUrl: player.avatarfull,
      settings: { profileurl: player.profileurl },
    })
    .onConflictDoUpdate({
      target: schema.linkedAccounts.provider,
      set: {
        externalUserId: player.steamid,
        displayName: player.personaname,
        avatarUrl: player.avatarfull,
      },
    });
  await setSettings({ "steam.id": player.steamid });
  return player;
}

export async function refreshSteamProfile() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "steam"))
    .limit(1);
  return rows[0] ?? null;
}

export async function pendingSyncRuns(limit = 10) {
  const db = await getDb();
  return db
    .select()
    .from(schema.syncRuns)
    .where(isNotNull(schema.syncRuns.startedAt))
    .orderBy(sql`${schema.syncRuns.createdAt} DESC`)
    .limit(limit);
}

export async function staleItemsCount(): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(schema.items)
    .where(sql`${schema.items.metadataUpdatedAt} IS NULL OR ${schema.items.metadataUpdatedAt} < ${cutoff}`);
  return rows[0]?.value ?? 0;
}

export { getProvider, lt };
