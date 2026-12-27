import type { MetadataProvider, NormalizedItem, SearchResult } from "./types";
import { fetchJson } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { getProviderCredentials } from "@/lib/settings";

const API = "https://api.igdb.com/v4";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 14;

interface IgdbGame {
  id: number;
  name: string;
  summary?: string;
  storyline?: string;
  cover?: { image_id: string };
  first_release_date?: number;
  total_rating?: number;
  aggregated_rating?: number;
  genres?: Array<{ name: string }>;
  platforms?: Array<{ name: string }>;
  involved_companies?: Array<{
    developer?: boolean;
    publisher?: boolean;
    company?: { name: string };
  }>;
  screenshots?: Array<{ image_id: string }>;
  url?: string;
  game_modes?: Array<{ name: string }>;
}

interface TwitchToken {
  access_token: string;
  expires_in: number;
}

const globalForIgdb = globalThis as unknown as {
  __igdbToken?: { token: string; expires: number; credKey?: string };
};

async function igdbToken(): Promise<string | null> {
  const creds = await getProviderCredentials();
  if (!creds.igdbClientId || !creds.igdbClientSecret) return null;
  const credKey = `${creds.igdbClientId}:${creds.igdbClientSecret}`;
  const cached = globalForIgdb.__igdbToken;
  if (cached && cached.credKey === credKey && cached.expires > Date.now() + 60_000) {
    return cached.token;
  }

  const params = new URLSearchParams({
    client_id: creds.igdbClientId,
    client_secret: creds.igdbClientSecret,
    grant_type: "client_credentials",
  });
  const data = await fetchJson<TwitchToken>(`${TOKEN_URL}?${params.toString()}`, {
    method: "POST",
    provider: "igdb",
  });
  globalForIgdb.__igdbToken = {
    token: data.access_token,
    expires: Date.now() + (data.expires_in - 120) * 1000,
    credKey,
  };
  return data.access_token;
}

async function igdbQuery<T>(endpoint: string, body: string): Promise<T> {
  const creds = await getProviderCredentials();
  const token = await igdbToken();
  if (!token) throw new Error("IGDB 未配置，请在设置页填写 Twitch Client ID / Secret");
  await acquireToken("igdb", 3.5, 4);
  return fetchJson<T>(`${API}/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": creds.igdbClientId,
      Authorization: `Bearer ${token}`,
      "Content-Type": "text/plain",
    },
    body,
    provider: "igdb",
  });
}

function coverUrl(imageId?: string, size = "t_cover_big") {
  return imageId ? `https://images.igdb.com/igdb/image/upload/${size}/${imageId}.jpg` : undefined;
}

function mapSearch(game: IgdbGame): SearchResult {
  const year = game.first_release_date
    ? new Date(game.first_release_date * 1000).getFullYear()
    : undefined;
  return {
    provider: "igdb",
    externalId: String(game.id),
    type: "game",
    title: game.name,
    year,
    coverUrl: coverUrl(game.cover?.image_id),
    summary: game.summary,
    externalRating: game.total_rating ? { igdb: Number((game.total_rating / 10).toFixed(1)) } : undefined,
    url: game.url,
  };
}

const FIELDS =
  "name,summary,storyline,cover.image_id,first_release_date,total_rating,aggregated_rating,genres.name,platforms.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,screenshots.image_id,url,game_modes.name";

export const igdbProvider: MetadataProvider = {
  id: "igdb",
  label: "IGDB",
  supports: ["game"],
  requiresKey: true,

  async configured() {
    const creds = await getProviderCredentials();
    return Boolean(creds.igdbClientId && creds.igdbClientSecret);
  },

  async search(query, _type, opts) {
    if (!query.trim()) return [];
    const creds = await getProviderCredentials();
    if (!creds.igdbClientId) return [];

    const key = `search:${query.trim().toLowerCase()}`;
    const games = await cachedJson<IgdbGame[]>("igdb", key, TTL_SEARCH, () =>
      igdbQuery<IgdbGame[]>(
        "games",
        `search "${query.replace(/["\\]/g, "")}"; fields ${FIELDS}; limit ${Math.min(opts?.limit ?? 20, 50)};`,
      ),
    );
    return games.map(mapSearch);
  },

  async getDetail(externalId): Promise<NormalizedItem> {
    const games = await igdbQuery<IgdbGame[]>("games", `fields ${FIELDS}; where id = ${Number(externalId)};`);
    const game = games[0];
    if (!game) throw new Error("IGDB 未找到该游戏");
    const date = game.first_release_date ? new Date(game.first_release_date * 1000) : null;
    const developers = (game.involved_companies ?? []).filter((c) => c.developer).map((c) => c.company?.name ?? "");
    const publishers = (game.involved_companies ?? []).filter((c) => c.publisher).map((c) => c.company?.name ?? "");

    return {
      provider: "igdb",
      externalId: String(game.id),
      type: "game",
      title: game.name,
      summary: game.summary || game.storyline,
      coverUrl: coverUrl(game.cover?.image_id),
      releaseDate: date ? date.toISOString().slice(0, 10) : undefined,
      year: date?.getFullYear(),
      genres: game.genres?.map((g) => g.name) ?? [],
      externalRating: game.total_rating
        ? {
            igdb: Number((game.total_rating / 10).toFixed(1)),
            igdbAggregated: game.aggregated_rating ?? 0,
          }
        : undefined,
      metadata: {
        igdbId: game.id,
        igdbUrl: game.url,
        gameModes: game.game_modes?.map((m) => m.name),
        screenshots: game.screenshots?.slice(0, 8).map((s) => coverUrl(s.image_id, "t_screenshot_med")),
      },
      details: {
        game: {
          platforms: game.platforms?.map((p) => p.name) ?? [],
          developers: developers.filter(Boolean),
          publishers: publishers.filter(Boolean),
        },
      },
      people: [
        ...developers.filter(Boolean).map((name) => ({ name, role: "studio" })),
        ...publishers.filter(Boolean).map((name) => ({ name, role: "publisher" })),
      ],
      url: game.url,
    };
  },
};
