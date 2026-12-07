import type { MediaType } from "@/db/schema";
import type {
  MetadataProvider,
  NormalizedItem,
  ProviderSearchOptions,
  SearchResult,
} from "./types";
import { fetchJson, ProviderError, toISODate, yearOfDate } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { getProviderCredentials } from "@/lib/settings";

const BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 7;

interface TmdbSearchResponse {
  results: Array<{
    id: number;
    media_type?: string;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    release_date?: string;
    first_air_date?: string;
    poster_path?: string | null;
    overview?: string;
    vote_average?: number;
    genre_ids?: number[];
  }>;
}

interface TmdbPerson {
  id: number;
  name: string;
  character?: string;
  job?: string;
  profile_path?: string | null;
  order?: number;
}

interface TmdbMovie {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  release_date?: string;
  runtime?: number;
  vote_average?: number;
  vote_count?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  homepage?: string;
  tagline?: string;
  status?: string;
  genres?: Array<{ id: number; name: string }>;
  production_countries?: Array<{ iso_3166_1: string; name: string }>;
  spoken_languages?: Array<{ iso_639_1: string; name: string }>;
  production_companies?: Array<{ name: string }>;
  credits?: { cast?: TmdbPerson[]; crew?: TmdbPerson[] };
  external_ids?: { imdb_id?: string | null };
}

interface TmdbTv extends Omit<TmdbMovie, "runtime" | "title" | "original_title" | "release_date"> {
  name?: string;
  original_name?: string;
  first_air_date?: string;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: Array<{
    season_number: number;
    episode_count: number;
    name: string;
    air_date?: string | null;
    poster_path?: string | null;
  }>;
  networks?: Array<{ name: string }>;
  created_by?: Array<{ name: string }>;
  last_episode_to_air?: { runtime?: number | null };
  origin_country?: string[];
  languages?: string[];
}

async function tmdbFetch<T>(path: string, key: string): Promise<T> {
  return fetchJson<T>(`${BASE}${path}${path.includes("?") ? "&" : "?"}language=zh-CN`, {
    headers: {
      Authorization: `Bearer ${key}`,
      accept: "application/json",
    },
    provider: "tmdb",
  });
}

function poster(path?: string | null, size: "w342" | "w500" = "w500") {
  return path ? `${IMG}/${size}${path}` : undefined;
}

const REGION_NAMES = (() => {
  try {
    return new Intl.DisplayNames(["zh-CN"], { type: "region" });
  } catch {
    return null;
  }
})();

/** TMDB returns ISO-3166 codes; store the same Chinese names as Bangumi. */
function countryName(code: string) {
  const normalized = code.trim().toUpperCase();
  if (REGION_NAMES && /^[A-Z]{2}$/.test(normalized)) {
    const label = REGION_NAMES.of(normalized);
    if (label && label !== normalized) return label;
  }
  return code;
}

function backdrop(path?: string | null) {
  return path ? `${IMG}/w1280${path}` : undefined;
}

function mapSearchResult(
  raw: TmdbSearchResponse["results"][number],
  type: MediaType,
  sourceType?: "movie" | "tv",
): SearchResult {
  const date = raw.release_date || raw.first_air_date;
  const isTv = sourceType ? sourceType === "tv" : type === "tv" || type === "anime_series";
  return {
    provider: "tmdb",
    externalId: String(raw.id),
    type,
    sourceType,
    title: raw.title || raw.name || raw.original_title || raw.original_name || "未命名",
    originalTitle: raw.original_title || raw.original_name,
    year: yearOfDate(date),
    coverUrl: poster(raw.poster_path),
    summary: raw.overview,
    externalRating: raw.vote_average ? { tmdb: Number(raw.vote_average.toFixed(1)) } : undefined,
    url: `https://www.themoviedb.org/${isTv ? "tv" : "movie"}/${raw.id}`,
  };
}

export const tmdbProvider: MetadataProvider = {
  id: "tmdb",
  label: "TMDB",
  supports: ["movie", "tv", "documentary", "anime_series", "anime_movie"],
  requiresKey: true,

  async configured() {
    const creds = await getProviderCredentials();
    return Boolean(creds.tmdbToken);
  },

  async search(query, type, opts) {
    if (!query.trim()) return [];
    const creds = await getProviderCredentials();
    if (!creds.tmdbToken) return [];
    await acquireToken("tmdb", 20, 10);

    const isTvEndpoint = type === "tv" || type === "anime_series";
    const isAnime = type === "anime_series" || type === "anime_movie";
    const endpoint = isTvEndpoint ? "tv" : "movie";
    const sourceType = isTvEndpoint ? "tv" : "movie";
    const cacheKey = `search:${endpoint}:${query.trim().toLowerCase()}`;
    const data = await cachedJson<TmdbSearchResponse>(`tmdb`, cacheKey, TTL_SEARCH, () =>
      tmdbFetch<TmdbSearchResponse>(`/search/${endpoint}?query=${encodeURIComponent(query)}&include_adult=false&page=1`, creds.tmdbToken),
    );

    let results = data.results ?? [];
    if (type === "documentary") {
      results = results.filter((r) => (r.genre_ids ?? []).includes(99));
    }
    if (isAnime) {
      results = results.filter((r) => (r.genre_ids ?? []).includes(16));
    }

    const year = opts?.year;
    if (year) {
      results = results.filter((r) => {
        const y = yearOfDate(r.release_date || r.first_air_date);
        return y === undefined || Math.abs(y - year) <= 1;
      });
    }

    return results.slice(0, opts?.limit ?? 20).map((r) => ({
      ...mapSearchResult(r, type, sourceType),
      type,
    }));
  },

  async searchAll(query, types, opts) {
    const wanted = types.filter((type) =>
      ["movie", "tv", "documentary", "anime_series", "anime_movie"].includes(type),
    );
    if (!query.trim() || !wanted.length) return [];
    const creds = await getProviderCredentials();
    if (!creds.tmdbToken) return [];
    await acquireToken("tmdb", 20, 10);

    const cacheKey = `search:multi:${query.trim().toLowerCase()}`;
    const data = await cachedJson<TmdbSearchResponse>("tmdb", cacheKey, TTL_SEARCH, () =>
      tmdbFetch<TmdbSearchResponse>(
        `/search/multi?query=${encodeURIComponent(query)}&include_adult=false&page=1`,
        creds.tmdbToken,
      ),
    );

    const results: SearchResult[] = [];
    for (const raw of data.results ?? []) {
      if (raw.media_type !== "movie" && raw.media_type !== "tv") continue;
      const isAnimation = (raw.genre_ids ?? []).includes(16);
      const isDocumentary = (raw.genre_ids ?? []).includes(99);
      if (isAnimation) {
        const animeType: MediaType = raw.media_type === "tv" ? "anime_series" : "anime_movie";
        if (wanted.includes(animeType)) {
          results.push(mapSearchResult(raw, animeType, raw.media_type));
          continue;
        }
      }
      const resultType: MediaType = isDocumentary ? "documentary" : raw.media_type;
      if (!wanted.includes(resultType)) continue;
      results.push(mapSearchResult(raw, resultType, raw.media_type));
    }

    return results.slice(0, opts?.limit ?? 20);
  },

  async getDetail(externalId, type, sourceType) {
    const creds = await getProviderCredentials();
    if (!creds.tmdbToken) throw new Error("TMDB 未配置，请在设置页填入 Read Access Token");
    await acquireToken("tmdb", 20, 10);

    let isTv =
      sourceType === "tv" || sourceType === "movie"
        ? sourceType === "tv"
        : type === "tv" || type === "anime_series";

    const loadDetail = (tv: boolean) => {
      const path = tv ? `/tv/${externalId}` : `/movie/${externalId}`;
      const cacheKey = `detail:${tv ? "tv" : "movie"}:${externalId}`;
      return cachedJson<TmdbTv & TmdbMovie>(`tmdb`, cacheKey, TTL_DETAIL, () =>
        tmdbFetch<TmdbTv & TmdbMovie>(
          `${path}?append_to_response=credits,external_ids`,
          creds.tmdbToken,
        ),
      );
    };

    let raw: TmdbTv & TmdbMovie;
    if (!sourceType && type === "documentary") {
      // Old client payloads and cached search results may not carry sourceType.
      // A documentary can be a movie or a TV series, so try the correct endpoint.
      try {
        raw = await loadDetail(false);
      } catch (error) {
        if (!(error instanceof ProviderError) || error.status !== 404) throw error;
        isTv = true;
        raw = await loadDetail(true);
      }
      if (!raw.genres?.some((genre) => genre.id === 99)) {
        try {
          const tvRaw = await loadDetail(true);
          if (tvRaw.genres?.some((genre) => genre.id === 99)) {
            raw = tvRaw;
            isTv = true;
          }
        } catch {
          // keep the movie result if the TV lookup also fails
        }
      }
    } else {
      raw = await loadDetail(isTv);
    }

    const genres = raw.genres ?? [];
    const isDocumentary = genres.some((g) => g.id === 99);
    const finalType: MediaType =
      type === "anime_series" || type === "anime_movie"
        ? type
        : type === "documentary"
          ? "documentary"
          : isDocumentary
            ? "documentary"
            : isTv
              ? "tv"
              : "movie";
    const date = raw.release_date || raw.first_air_date;
    const year = yearOfDate(date);

    const cast = (raw.credits?.cast ?? []).slice(0, 10).map((p) => ({
      name: p.name,
      role: "cast" as const,
      character: p.character,
      imageUrl: poster(p.profile_path, "w342"),
    }));
    const directors = (raw.credits?.crew ?? [])
      .filter((p) => p.job === "Director")
      .map((p) => ({ name: p.name, role: "director" as const, imageUrl: poster(p.profile_path, "w342") }));
    const creators = (raw.created_by ?? []).map((p) => ({ name: p.name, role: "director" as const }));
    const companies = (raw.production_companies ?? []).slice(0, 6).map((c) => ({
      name: c.name,
      role: "studio" as const,
    }));

    const item: NormalizedItem = {
      provider: "tmdb",
      externalId: String(externalId),
      type: finalType,
      title: raw.title || raw.name || raw.original_title || raw.original_name || "未命名",
      originalTitle: raw.original_title || raw.original_name,
      aliases: [raw.original_title, raw.original_name].filter(Boolean) as string[],
      coverUrl: poster(raw.poster_path, "w500"),
      backdropUrl: backdrop(raw.backdrop_path),
      summary: raw.overview || undefined,
      releaseDate: toISODate(date),
      year,
      genres: genres.map((g) => g.name),
      countries: (raw.origin_country?.map(countryName) ??
        raw.production_countries?.map((c) => c.name || countryName(c.iso_3166_1)) ??
        []
      ).filter(Boolean),
      languages: raw.spoken_languages?.map((l) => l.name) ?? raw.languages ?? [],
      externalRating: raw.vote_average
        ? { tmdb: Number(raw.vote_average.toFixed(1)), tmdbVotes: raw.vote_count ?? 0 }
        : undefined,
      metadata: {
        tmdbMediaType: isTv ? "tv" : "movie",
        tmdbUrl: `https://www.themoviedb.org/${isTv ? "tv" : "movie"}/${externalId}`,
        homepage: raw.homepage || undefined,
        tagline: raw.tagline || undefined,
        status: raw.status,
        imdbId: raw.external_ids?.imdb_id ?? undefined,
        seasons: raw.seasons
          ?.filter((s) => s.season_number > 0)
          .map((s) => ({
            season: s.season_number,
            episodes: s.episode_count,
            name: s.name,
            airDate: s.air_date ?? undefined,
          })),
      },
      details: {
        video: {
          runtimeMin: isTv
            ? raw.episode_run_time?.[0] ?? raw.last_episode_to_air?.runtime ?? undefined
            : raw.runtime ?? undefined,
          seasonsCount: raw.number_of_seasons ?? undefined,
          episodesCount: raw.number_of_episodes ?? undefined,
          status: raw.status?.includes("Ended") ? "完结" : raw.status ? "连载" : undefined,
          studio: companies.map((c) => c.name),
          network: raw.networks?.map((n) => n.name) ?? [],
          seasonYear: year,
        },
      },
      people: [...directors, ...creators, ...cast, ...companies],
      url: `https://www.themoviedb.org/${isTv ? "tv" : "movie"}/${externalId}`,
    };

    return item;
  },
};
