import type { MediaType } from "@/db/schema";
import type { ImportedEntry, MetadataProvider, NormalizedItem, SearchResult } from "./types";
import { fetchJson, yearOfDate } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { getProviderCredentials } from "@/lib/settings";

const STORE = "https://store.steampowered.com";
const API = "https://api.steampowered.com";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 30;

interface StoreSearchItem {
  type: string;
  id: number;
  name: string;
  tiny_image?: string;
  metascore?: string;
  price?: { final: number; currency: string };
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
}

interface StoreSearchResponse {
  total?: number;
  items?: StoreSearchItem[];
}

interface AppDetailsData {
  name: string;
  type: string;
  steam_appid: number;
  short_description?: string;
  detailed_description?: string;
  header_image?: string;
  capsule_image?: string;
  background?: string;
  screenshots?: Array<{ id: number; path_thumbnail: string; path_full: string }>;
  movies?: Array<{ id: number; name: string; thumbnail: string; webm?: { max: string } }>;
  genres?: Array<{ id: string; description: string }>;
  developers?: string[];
  publishers?: string[];
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
  release_date?: { coming_soon?: boolean; date?: string };
  metacritic?: { score: number; url?: string };
  recommendations?: { total: number };
  is_free?: boolean;
  categories?: Array<{ id: number; description: string }>;
}

type AppDetailsResponse = Record<string, { success: boolean; data?: AppDetailsData }>;

interface OwnedGame {
  appid: number;
  name: string;
  playtime_forever: number;
  playtime_2weeks?: number;
  rtime_last_played?: number;
  img_icon_url?: string;
  has_community_visible_stats?: boolean;
}

interface OwnedGamesResponse {
  response: { game_count?: number; games?: OwnedGame[] };
}

export interface SteamPlayer {
  steamid: string;
  personaname: string;
  avatarfull: string;
  profileurl: string;
  communityvisibilitystate: number;
}

interface PlayerSummariesResponse {
  response: { players?: SteamPlayer[] };
}

function toHttps(url?: string) {
  if (!url) return undefined;
  return url.replace(/^http:\/\//, "https://");
}

/**
 * Steam localises release dates (`2011 年 4 月 18 日`, `18 Apr, 2011`, `Apr 18, 2011`).
 * V8 only parses some of those, so be explicit about the common shapes.
 */
function parseSteamDate(raw?: string): Date | null {
  if (!raw) return null;
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct;

  const cn = raw.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (cn) return new Date(Date.UTC(Number(cn[1]), Number(cn[2]) - 1, Number(cn[3])));

  const dmy = raw.match(/(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})/);
  if (dmy) {
    const parsed = new Date(`${dmy[2]} ${dmy[1]}, ${dmy[3]} UTC`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  const yearOnly = raw.match(/(\d{4})/);
  if (yearOnly) return new Date(Date.UTC(Number(yearOnly[1]), 0, 1));
  return null;
}

function platformsOf(platforms?: AppDetailsData["platforms"]) {
  if (!platforms) return [];
  const result: string[] = [];
  if (platforms.windows) result.push("Windows");
  if (platforms.mac) result.push("macOS");
  if (platforms.linux) result.push("Linux");
  return result;
}

export const steamProvider: MetadataProvider = {
  id: "steam",
  label: "Steam",
  supports: ["game"],
  requiresKey: false,

  async configured() {
    return true;
  },

  async search(query, _type, opts) {
    if (!query.trim()) return [];
    await acquireToken("steam-store", 1.2, 3);
    const key = `search:${query.trim().toLowerCase()}`;
    const data = await cachedJson<StoreSearchResponse>("steam", key, TTL_SEARCH, () =>
      fetchJson<StoreSearchResponse>(
        `${STORE}/api/storesearch/?term=${encodeURIComponent(query)}&l=schinese&cc=CN`,
        { provider: "steam" },
      ),
    );

    return (data.items ?? [])
      .filter((item) => item.type === "app" || !item.type)
      .slice(0, opts?.limit ?? 20)
      .map<SearchResult>((item) => ({
        provider: "steam",
        externalId: String(item.id),
        type: "game",
        title: item.name,
        coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${item.id}/header.jpg`,
        externalRating: item.metascore ? { metacritic: Number(item.metascore) } : undefined,
        url: `${STORE}/app/${item.id}`,
      }));
  },

  async getDetail(externalId): Promise<NormalizedItem> {
    const appid = Number(externalId);
    if (!Number.isFinite(appid)) throw new Error("无效的 Steam AppID");
    await acquireToken("steam-appdetails", 0.55, 2);

    const data = await cachedJson<AppDetailsResponse>("steam", `appdetails:${appid}`, TTL_DETAIL, () =>
      fetchJson<AppDetailsResponse>(
        `${STORE}/api/appdetails?appids=${appid}&l=schinese&cc=cn`,
        { provider: "steam" },
      ),
    );

    const entry = data[String(appid)];
    if (!entry?.success || !entry.data) throw new Error("Steam 未返回该游戏的信息（可能已下架或区域限制）");
    const app = entry.data;

    const releaseDate = app.release_date?.date && !app.release_date.coming_soon
      ? parseSteamDate(app.release_date.date)
      : null;

    return {
      provider: "steam",
      externalId: String(appid),
      type: "game" as MediaType,
      title: app.name,
      summary: app.short_description || app.detailed_description?.replace(/<[^>]+>/g, "").slice(0, 800),
      coverUrl: toHttps(app.header_image || app.capsule_image),
      backdropUrl: toHttps(app.background),
      releaseDate: releaseDate ? releaseDate.toISOString().slice(0, 10) : undefined,
      year: releaseDate ? releaseDate.getUTCFullYear() : undefined,
      genres: app.genres?.map((g) => g.description) ?? [],
      externalRating: app.metacritic?.score ? { metacritic: app.metacritic.score } : undefined,
      metadata: {
        steamAppid: appid,
        steamUrl: `${STORE}/app/${appid}`,
        screenshots: app.screenshots?.slice(0, 8).map((s) => toHttps(s.path_full)) ?? [],
        recommendations: app.recommendations?.total,
        isFree: app.is_free,
        categories: app.categories?.map((c) => c.description),
      },
      details: {
        game: {
          platforms: platformsOf(app.platforms),
          developers: app.developers ?? [],
          publishers: app.publishers ?? [],
          steamAppid: appid,
        },
      },
      people: [
        ...(app.developers ?? []).map((name) => ({ name, role: "studio" as const })),
        ...(app.publishers ?? []).map((name) => ({ name, role: "publisher" as const })),
      ],
      url: `${STORE}/app/${appid}`,
    };
  },
};

/* ------------------------------------------------------------- account API */

export async function resolveSteamId(input: string, apiKey: string): Promise<SteamPlayer> {
  const value = input.trim();
  if (!value) throw new Error("请输入 SteamID 或个人主页链接");

  let steamId = "";
  const profileMatch = value.match(/steamcommunity\.com\/profiles\/(\d{17})/);
  const vanityMatch = value.match(/steamcommunity\.com\/id\/([^/?#]+)/);

  if (/^\d{17}$/.test(value)) {
    steamId = value;
  } else if (profileMatch) {
    steamId = profileMatch[1];
  } else if (vanityMatch) {
    await acquireToken("steam-api", 2, 2);
    const resolved = await fetchJson<{
      response: { success: number; steamid?: string; message?: string };
    }>(`${API}/ISteamUser/ResolveVanityURL/v1/?key=${apiKey}&vanityurl=${encodeURIComponent(vanityMatch[1])}`, {
      provider: "steam",
    });
    if (resolved.response.success !== 1 || !resolved.response.steamid) {
      throw new Error("无法解析该自定义主页链接，请直接填写 SteamID64");
    }
    steamId = resolved.response.steamid;
  } else if (/^[a-zA-Z0-9_-]{2,32}$/.test(value)) {
    await acquireToken("steam-api", 2, 2);
    const resolved = await fetchJson<{
      response: { success: number; steamid?: string };
    }>(`${API}/ISteamUser/ResolveVanityURL/v1/?key=${apiKey}&vanityurl=${encodeURIComponent(value)}`, {
      provider: "steam",
    });
    if (resolved.response.success !== 1 || !resolved.response.steamid) {
      throw new Error("无法解析该名称，请填写 SteamID64 或完整主页链接");
    }
    steamId = resolved.response.steamid;
  } else {
    throw new Error("无法识别的 SteamID / 链接格式");
  }

  const summary = await fetchPlayerSummary(steamId, apiKey);
  if (!summary) throw new Error("未找到该 Steam 用户");
  return summary;
}

export async function fetchPlayerSummary(steamId: string, apiKey: string): Promise<SteamPlayer | null> {
  await acquireToken("steam-api", 2, 2);
  const data = await fetchJson<PlayerSummariesResponse>(
    `${API}/ISteamUser/GetPlayerSummaries/v2/?key=${apiKey}&steamids=${steamId}`,
    { provider: "steam" },
  );
  return data.response.players?.[0] ?? null;
}

export async function fetchOwnedGames(steamId: string, apiKey: string): Promise<OwnedGame[]> {
  await acquireToken("steam-api", 1, 1);
  const data = await fetchJson<OwnedGamesResponse>(
    `${API}/IPlayerService/GetOwnedGames/v1/?key=${apiKey}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1&format=json`,
    { provider: "steam" },
    );
  const games = data.response.games ?? [];
  if (!games.length) {
    throw new Error(
      "没有获取到任何游戏。请确认 Steam 隐私设置中的「游戏详情」为公开，且账号中确实有游戏。",
    );
  }
  return games;
}

export async function fetchAchievements(
  steamId: string,
  apiKey: string,
  appid: number,
): Promise<{ total: number; unlocked: number } | null> {
  try {
    await acquireToken("steam-api", 2, 2);
    const schema = await fetchJson<{ game?: { availableGameStats?: { achievements?: unknown[] } } }>(
      `${API}/ISteamUserStats/GetSchemaForGame/v2/?key=${apiKey}&appid=${appid}`,
      { provider: "steam" },
    );
    const total = schema.game?.availableGameStats?.achievements?.length ?? 0;
    if (!total) return null;

    const player = await fetchJson<{
      playerstats?: { achievements?: Array<{ achieved: number }> };
    }>(`${API}/ISteamUserStats/GetPlayerAchievements/v1/?key=${apiKey}&steamid=${steamId}&appid=${appid}&l=schinese`, {
      provider: "steam",
    });
    const unlocked = player.playerstats?.achievements?.filter((a) => a.achieved === 1).length ?? 0;
    return { total, unlocked };
  } catch {
    return null;
  }
}

export async function* steamLibrary(
  steamId: string,
  apiKey: string,
  onProgress?: (message: string) => void,
): AsyncGenerator<ImportedEntry> {
  const games = await fetchOwnedGames(steamId, apiKey);
  onProgress?.(`Steam 返回 ${games.length} 款游戏`);
  for (const game of games) {
    yield {
      provider: "steam",
      externalId: String(game.appid),
      type: "game",
      title: game.name,
      totalTimeMin: game.playtime_forever,
      lastPlayedAt: game.rtime_last_played ? new Date(game.rtime_last_played * 1000) : undefined,
      metadata: {
        steamAppid: game.appid,
        playtime2weeks: game.playtime_2weeks,
        rtimeLastPlayed: game.rtime_last_played,
      },
    };
  }
}

export function steamCover(appid: number) {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
}

export function steamYear(releaseDate?: string): number | undefined {
  return yearOfDate(releaseDate);
}
