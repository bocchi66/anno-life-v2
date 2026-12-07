import type { MediaType } from "@/db/schema";
import type {
  MetadataProvider,
  NormalizedItem,
  NormalizedPerson,
  ProviderSearchOptions,
  SearchResult,
} from "./types";
import { fetchJson, toISODate } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { getProviderCredentials } from "@/lib/settings";
import { classifyBookType } from "@/lib/comic";
import { isBookType } from "@/lib/media";

const BASE = "https://api.bgm.tv";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 7;

const BANGUMI_TYPE: Record<number, { type: MediaType | "book" | "game" }> = {
  1: { type: "book" },
  2: { type: "anime_series" },
};

interface BgmImages {
  large?: string;
  common?: string;
  medium?: string;
  small?: string;
  grid?: string;
}

interface BgmSubject {
  id: number;
  type: number;
  name: string;
  name_cn?: string;
  summary?: string;
  date?: string;
  platform?: string;
  images?: BgmImages;
  eps?: number;
  volumes?: number;
  rating?: { score?: number; rank?: number; total?: number };
  collection?: Record<string, number>;
  tags?: Array<{ name: string; count: number }>;
  infobox?: Array<{ key: string; value: string | Array<{ k?: string; v: string }> }>;
  air_date?: string;
}

interface BgmSearchResponse {
  data?: BgmSubject[];
  total?: number;
}

interface BgmPerson {
  id: number;
  name: string;
  relation: string;
  images?: BgmImages | null;
}

interface BgmEpisode {
  id: number;
  ep?: number;
  sort?: number;
  name?: string;
  name_cn?: string;
  airdate?: string;
  duration?: string;
}

async function bgmFetch<T>(path: string, ua: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(`${BASE}${path}`, {
    ...init,
    headers: {
      "User-Agent": ua,
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
    provider: "bangumi",
  });
}

function classifyBgmBook(raw: BgmSubject): MediaType {
  const labels = [raw.platform, ...(raw.tags ?? []).map((t) => t.name)].filter(
    (value): value is string => Boolean(value),
  );
  return classifyBookType(labels);
}

function subjectType(raw: BgmSubject, type: MediaType): MediaType {
  if (raw.type === 1 || isBookType(type)) {
    return type !== "book" && isBookType(type) ? type : classifyBgmBook(raw);
  }
  if (raw.platform === "剧场版") return "anime_movie";
  if (raw.platform === "TV" || raw.platform === "WEB" || raw.platform === "OVA") return "anime_series";
  return type;
}

function mapSearch(raw: BgmSubject, type: MediaType): SearchResult {
  const cover = raw.images?.large || raw.images?.common;
  return {
    provider: "bangumi",
    externalId: String(raw.id),
    type: isBookType(type) ? classifyBgmBook(raw) : subjectType(raw, type),
    title: raw.name_cn || raw.name,
    originalTitle: raw.name_cn ? raw.name : undefined,
    year: raw.date ? Number(raw.date.slice(0, 4)) : undefined,
    coverUrl: cover,
    summary: raw.summary,
    externalRating: raw.rating?.score ? { bangumi: Number(raw.rating.score.toFixed(1)) } : undefined,
    url: `https://bgm.tv/subject/${raw.id}`,
  };
}

const RELATION_ROLE: Array<[RegExp, string]> = [
  [/导演|監督|监督/, "director"],
  [/原作|作者|著者/, "author"],
  [/脚本|编剧|系列构成/, "writer"],
  [/动画制作|制作/, "studio"],
  [/音乐/, "composer"],
  [/人物设定|角色设计/, "designer"],
  [/声优|主演/, "cast"],
];

function mapRelation(relation: string): string {
  for (const [pattern, role] of RELATION_ROLE) if (pattern.test(relation)) return role;
  return "staff";
}

/** Resolve a Bangumi subject id to one of our media types (used by link paste). */
export async function bangumiSubjectType(id: string): Promise<MediaType> {
  const creds = await getProviderCredentials();
  const subject = await bgmFetch<BgmSubject>(`/v0/subjects/${id}`, creds.bangumiUserAgent);
  if (subject.type === 1) return classifyBgmBook(subject);
  return subject.platform === "剧场版" ? "anime_movie" : "anime_series";
}

export const bangumiProvider: MetadataProvider = {
  id: "bangumi",
  label: "Bangumi",
  supports: ["anime_series", "anime_movie", "book", "light_novel", "essay", "knowledge", "comic"],
  requiresKey: false,

  async configured() {
    return true;
  },

  async search(query, type, opts) {
    if (!query.trim()) return [];
    const creds = await getProviderCredentials();
    await acquireToken("bangumi", 3, 3);
    const bgmType = isBookType(type) ? 1 : 2;
    const key = `search:${bgmType}:${query.trim().toLowerCase()}`;

    const data = await cachedJson<BgmSearchResponse>("bangumi", key, TTL_SEARCH, () =>
      bgmFetch<BgmSearchResponse>("/v0/search/subjects?limit=20", creds.bangumiUserAgent, {
        method: "POST",
        body: JSON.stringify({
          keyword: query.trim(),
          sort: "match",
          filter: { type: [bgmType], nsfw: false },
        }),
      }),
    );

    const list = data.data ?? [];
    if (isBookType(type)) {
      return list
        .map((s) => mapSearch(s, type))
        .filter((r) => r.type === type)
        .slice(0, opts?.limit ?? 20);
    }
    const filtered =
      type === "anime_movie"
        ? list.filter((s) => s.platform === "剧场版")
        : type === "anime_series"
          ? list.filter((s) => s.platform !== "剧场版")
          : list;

    return filtered.slice(0, opts?.limit ?? 20).map((s) => mapSearch(s, type));
  },

  async searchAll(query, types, opts) {
    if (!query.trim()) return [];
    const creds = await getProviderCredentials();
    const wanted = types.filter((type) =>
      ["anime_series", "anime_movie", "book", "light_novel", "essay", "knowledge", "comic"].includes(type),
    );
    if (!wanted.length) return [];

    const jobs: Array<{ bgmType: number; baseType: MediaType }> = [];
    if (wanted.some((type) => type === "anime_series" || type === "anime_movie")) {
      jobs.push({ bgmType: 2, baseType: "anime_series" });
    }
    if (wanted.some((type) => isBookType(type))) jobs.push({ bgmType: 1, baseType: "book" });

    const results: SearchResult[] = [];
    for (const job of jobs) {
      await acquireToken("bangumi", 3, 3);
      const key = `search:${job.bgmType}:${query.trim().toLowerCase()}`;
      const data = await cachedJson<BgmSearchResponse>("bangumi", key, TTL_SEARCH, () =>
        bgmFetch<BgmSearchResponse>("/v0/search/subjects?limit=20", creds.bangumiUserAgent, {
          method: "POST",
          body: JSON.stringify({
            keyword: query.trim(),
            sort: "match",
            filter: { type: [job.bgmType], nsfw: false },
          }),
        }),
      );

      for (const subject of data.data ?? []) {
        const mapped = mapSearch(subject, job.baseType);
        if (wanted.includes(mapped.type)) results.push(mapped);
      }
    }

    return results.slice(0, opts?.limit ?? 20);
  },

  async getDetail(externalId, type): Promise<NormalizedItem> {
    const creds = await getProviderCredentials();
    await acquireToken("bangumi", 3, 3);

    const subject = await cachedJson<BgmSubject>(
      "bangumi",
      `subject:${externalId}`,
      TTL_DETAIL,
      () => bgmFetch<BgmSubject>(`/v0/subjects/${externalId}`, creds.bangumiUserAgent),
    );

    const [personsResult, episodesResult] = await Promise.all([
      cachedJson<BgmPerson[]>("bangumi", `persons:${externalId}`, TTL_DETAIL, () =>
        bgmFetch<BgmPerson[]>(`/v0/subjects/${externalId}/persons`, creds.bangumiUserAgent),
      ).catch(() => [] as BgmPerson[]),
      cachedJson<{ data?: BgmEpisode[] }>("bangumi", `episodes:${externalId}`, TTL_DETAIL, () =>
        bgmFetch<{ data?: BgmEpisode[] }>(`/v0/subjects/${externalId}/episodes?type=0&limit=100`, creds.bangumiUserAgent),
      ).catch(() => ({ data: [] })),
    ]);

    const episodes = episodesResult.data ?? [];
    const people: NormalizedPerson[] = (Array.isArray(personsResult) ? personsResult : []).map((p) => ({
      name: p.name,
      role: mapRelation(p.relation),
      imageUrl: p.images?.medium,
      character: p.relation,
    }));

    const infobox = subject.infobox ?? [];
    const getInfobox = (keys: string[]): string[] => {
      for (const entry of infobox) {
        if (keys.some((k) => entry.key.includes(k))) {
          if (typeof entry.value === "string") return [entry.value];
          if (Array.isArray(entry.value)) return entry.value.map((v) => v.v).filter(Boolean);
        }
      }
      return [];
    };

    const finalType = subjectType(subject, type);
    const year = subject.date ? Number(subject.date.slice(0, 4)) : subject.air_date ? Number(subject.air_date.slice(0, 4)) : undefined;
    const splitList = (values: string[]) =>
      values
        .flatMap((value) => value.split(/[、,，/／]/))
        .map((value) => value.trim())
        .filter(Boolean);

    // Bangumi rarely stores a country for anime; infer it from the staff /
    // broadcaster / distributor text, defaulting to Japan for TV & film anime.
    const infoboxText = infobox
      .map((entry) =>
        typeof entry.value === "string"
          ? entry.value
          : (entry.value ?? []).map((value) => value.v).join(" "),
      )
      .join(" ");
    const explicitCountries = splitList(getInfobox(["制片国家", "国家", "地区"]));
    const inferAnimeCountry = (): string[] => {
      const text = `${infoboxText} ${subject.summary ?? ""}`;
      if (/(中国|国产|大陆|内地|光线|十月文化|哔哩哔哩|bilibili|腾讯|爱奇艺|优酷)/i.test(text)) {
        return ["中国"];
      }
      if (/(韩国|韓|korean|서울)/i.test(text)) return ["韩国"];
      return ["日本"];
    };

    const normalized: NormalizedItem = {
      provider: "bangumi",
      externalId: String(subject.id),
      type: finalType,
      title: subject.name_cn || subject.name,
      originalTitle: subject.name_cn ? subject.name : undefined,
      aliases: [subject.name, subject.name_cn].filter(Boolean) as string[],
      coverUrl: subject.images?.large || subject.images?.common,
      summary: subject.summary,
      releaseDate: toISODate(subject.date || subject.air_date),
      year,
      genres: (subject.tags ?? []).slice(0, 8).map((t) => t.name),
      countries:
        finalType === "anime_series" || finalType === "anime_movie"
          ? explicitCountries.length
            ? explicitCountries
            : inferAnimeCountry()
          : explicitCountries,
      languages: splitList(getInfobox(["语言"])),
      externalRating: subject.rating?.score
        ? { bangumi: Number(subject.rating.score.toFixed(1)), bangumiRank: subject.rating.rank ?? 0 }
        : undefined,
      metadata: {
        bgmUrl: `https://bgm.tv/subject/${subject.id}`,
        platform: subject.platform,
        eps: subject.eps,
        volumes: subject.volumes,
        tags: subject.tags,
        collection: subject.collection,
      },
      people,
      details: isBookType(finalType)
          ? {
              book: {
                isbn13: getInfobox(["ISBN"])[0],
                publisher: getInfobox(["出版社"])[0],
                pageCount: Number(getInfobox(["页数"])[0]) || undefined,
                series: getInfobox(["丛书", "系列"])[0],
                format: subject.platform,
              },
            }
          : {
              video: {
                seasonsCount: 1,
                episodesCount: subject.eps,
                status: getInfobox(["播放状态"])[0],
                studio: getInfobox(["动画制作"]),
                seasonYear: year,
                season: getInfobox(["放送开始"]).length ? subject.date?.slice(0, 7) : undefined,
              },
              episodes: episodes.map((ep, index) => ({
                season: 1,
                episode: ep.sort ?? ep.ep ?? index + 1,
                title: ep.name_cn || ep.name,
                airDate: ep.airdate,
                runtimeMin: ep.duration ? Number(ep.duration) : undefined,
              })),
            },
      url: `https://bgm.tv/subject/${subject.id}`,
    };

    return normalized;
  },
};
