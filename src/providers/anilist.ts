import type { MediaType } from "@/db/schema";
import type { MetadataProvider, NormalizedItem, SearchResult } from "./types";
import { fetchJson } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";

const API = "https://graphql.anilist.co";
const TTL_SEARCH = 1000 * 60 * 60 * 12;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 7;

interface AniMedia {
  id: number;
  title: { romaji?: string; english?: string; native?: string };
  coverImage?: { extraLarge?: string; large?: string };
  bannerImage?: string;
  description?: string;
  startDate?: { year?: number; month?: number; day?: number };
  averageScore?: number;
  popularity?: number;
  seasonYear?: number;
  season?: string;
  format?: string;
  episodes?: number;
  duration?: number;
  genres?: string[];
  studios?: { nodes?: Array<{ name: string }> };
  siteUrl?: string;
  status?: string;
}

interface AniResponse {
  data?: { Page?: { media?: AniMedia[] }; Media?: AniMedia };
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  await acquireToken("anilist", 1.4, 3);
  return fetchJson<T>(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    provider: "anilist",
  });
}

function dateOf(media: AniMedia): string | undefined {
  const d = media.startDate;
  if (!d?.year) return undefined;
  return `${d.year}-${String(d.month ?? 1).padStart(2, "0")}-${String(d.day ?? 1).padStart(2, "0")}`;
}

function mapMedia(media: AniMedia, type: MediaType): SearchResult {
  return {
    provider: "anilist",
    externalId: String(media.id),
    type,
    title: media.title.english || media.title.romaji || media.title.native || "未命名",
    originalTitle: media.title.native,
    year: media.startDate?.year,
    coverUrl: media.coverImage?.extraLarge || media.coverImage?.large,
    externalRating: media.averageScore ? { anilist: Number((media.averageScore / 10).toFixed(1)) } : undefined,
    url: media.siteUrl,
  };
}

const MEDIA_FIELDS = `
  id title { romaji english native } coverImage { extraLarge large } bannerImage
  description(asHtml: false) startDate { year month day } averageScore popularity
  seasonYear season format episodes duration genres studios(isMain: true) { nodes { name } }
  status siteUrl
`;

export const anilistProvider: MetadataProvider = {
  id: "anilist",
  label: "AniList",
  supports: ["anime_series", "anime_movie"],
  requiresKey: false,

  async configured() {
    return true;
  },

  async search(query, type, opts) {
    if (!query.trim()) return [];
    const key = `search:${query.trim().toLowerCase()}`;
    const data = await cachedJson<AniResponse>("anilist", key, TTL_SEARCH, () =>
      gql<AniResponse>(
        `query ($search: String) { Page(page: 1, perPage: 20) { media(search: $search, type: ANIME, sort: SEARCH_MATCH) { ${MEDIA_FIELDS} } } }`,
        { search: query.trim() },
      ),
    );
    const list = (data.data?.Page?.media ?? []).filter((m) => {
      const isMovie = m.format === "MOVIE";
      return type === "anime_movie" ? isMovie : !isMovie;
    });
    return list.slice(0, opts?.limit ?? 20).map((m) => mapMedia(m, type));
  },

  async searchAll(query, types, opts) {
    if (!query.trim()) return [];
    if (!types.some((type) => type === "anime_series" || type === "anime_movie")) return [];

    const key = `search:${query.trim().toLowerCase()}`;
    const data = await cachedJson<AniResponse>("anilist", key, TTL_SEARCH, () =>
      gql<AniResponse>(
        `query ($search: String) { Page(page: 1, perPage: 20) { media(search: $search, type: ANIME, sort: SEARCH_MATCH) { ${MEDIA_FIELDS} } } }`,
        { search: query.trim() },
      ),
    );

    return (data.data?.Page?.media ?? [])
      .map((media) => mapMedia(media, media.format === "MOVIE" ? "anime_movie" : "anime_series"))
      .filter((result) => types.includes(result.type))
      .slice(0, opts?.limit ?? 20);
  },

  async getDetail(externalId, type): Promise<NormalizedItem> {
    const data = await cachedJson<AniResponse>("anilist", `media:${externalId}`, TTL_DETAIL, () =>
      gql<AniResponse>(`query ($id: Int) { Media(id: $id, type: ANIME) { ${MEDIA_FIELDS} } }`, {
        id: Number(externalId),
      }),
    );
    const media = data.data?.Media;
    if (!media) throw new Error("AniList 未找到该作品");
    const finalType: MediaType = media.format === "MOVIE" ? "anime_movie" : "anime_series";
    const studios = media.studios?.nodes?.map((n) => n.name) ?? [];

    return {
      provider: "anilist",
      externalId: String(media.id),
      type: finalType,
      title: media.title.english || media.title.romaji || media.title.native || "未命名",
      originalTitle: media.title.native,
      aliases: [media.title.romaji, media.title.english].filter(Boolean) as string[],
      coverUrl: media.coverImage?.extraLarge || media.coverImage?.large,
      backdropUrl: media.bannerImage,
      summary: media.description?.replace(/<[^>]+>/g, ""),
      releaseDate: dateOf(media),
      year: media.startDate?.year,
      genres: media.genres,
      externalRating: media.averageScore
        ? {
            anilist: Number((media.averageScore / 10).toFixed(1)),
            anilistPopularity: media.popularity ?? 0,
          }
        : undefined,
      metadata: {
        anilistId: media.id,
        anilistUrl: media.siteUrl,
        season: media.season,
        format: media.format,
        status: media.status,
      },
      details: {
        video: {
          episodesCount: media.episodes,
          runtimeMin: media.duration,
          status: media.status === "FINISHED" ? "完结" : "连载",
          studio: studios,
          seasonYear: media.seasonYear,
          season: media.season,
        },
      },
      people: studios.map((name) => ({ name, role: "studio" })),
      url: media.siteUrl,
    };
  },
};
