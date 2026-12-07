import type { MetadataProvider, NormalizedItem, SearchResult } from "./types";
import { fetchJson, toISODate, yearOfDate } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { getProviderCredentials } from "@/lib/settings";
import { classifyBookType } from "@/lib/comic";

const BASE = "https://www.googleapis.com/books/v1";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 14;

interface GBVolume {
  id: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    description?: string;
    pageCount?: number;
    categories?: string[];
    language?: string;
    averageRating?: number;
    ratingsCount?: number;
    imageLinks?: { thumbnail?: string; smallThumbnail?: string; large?: string };
    industryIdentifiers?: Array<{ type: string; identifier: string }>;
    maturityRating?: string;
    printType?: string;
  };
  saleInfo?: { listPrice?: { amount: number; currencyCode: string } };
}

interface GBList {
  totalItems?: number;
  items?: GBVolume[];
}

function httpsify(url?: string) {
  return url?.replace(/^http:\/\//, "https://").replace(/&zoom=\d+/, "&zoom=1");
}

function mapVolume(volume: GBVolume): SearchResult {
  const info = volume.volumeInfo ?? {};
  return {
    provider: "googlebooks",
    externalId: volume.id,
    type: classifyBookType(info.categories),
    title: info.title ?? "未命名",
    originalTitle: info.subtitle,
    year: yearOfDate(info.publishedDate),
    coverUrl: httpsify(info.imageLinks?.thumbnail || info.imageLinks?.large),
    summary: info.description,
    externalRating: info.averageRating
      ? { googlebooks: info.averageRating, googlebooksVotes: info.ratingsCount ?? 0 }
      : undefined,
    url: `https://books.google.com/books?id=${volume.id}`,
  };
}

async function withKey(path: string) {
  const creds = await getProviderCredentials();
  const sep = path.includes("?") ? "&" : "?";
  return `${BASE}${path}${creds.googleBooksKey ? `${sep}key=${encodeURIComponent(creds.googleBooksKey)}` : ""}`;
}

async function searchVolumes(query: string, limit: number): Promise<SearchResult[]> {
  await acquireToken("googlebooks", 4, 4);
  const url = await withKey(
    `/volumes?q=${encodeURIComponent(query)}&maxResults=20&printType=books&orderBy=relevance&langRestrict=`,
  );
  const key = `search:v2:${query.trim().toLowerCase()}`;
  const data = await cachedJson<GBList>("googlebooks", key, TTL_SEARCH, () =>
    fetchJson<GBList>(url, { provider: "googlebooks" }),
  );
  return (data.items ?? []).slice(0, limit).map(mapVolume);
}

function filterByTypes(results: SearchResult[], types: string[]): SearchResult[] {
  if (!types.length) return results;
  return results.filter((result) => types.includes(result.type));
}

export const googleBooksProvider: MetadataProvider = {
  id: "googlebooks",
  label: "Google Books",
  supports: ["book", "light_novel", "essay", "knowledge", "comic"],
  requiresKey: false,

  async configured() {
    return true;
  },

  async search(query, type, opts) {
    if (!query.trim()) return [];
    const results = await searchVolumes(query, opts?.limit ?? 20);
    return filterByTypes(results, [type]);
  },

  async searchAll(query, types, opts) {
    if (!query.trim()) return [];
    const results = await searchVolumes(query, opts?.limit ?? 20);
    return filterByTypes(results, types);
  },

  async getDetail(externalId, type): Promise<NormalizedItem> {
    await acquireToken("googlebooks", 4, 4);
    const url = await withKey(`/volumes/${encodeURIComponent(externalId)}`);
    const volume = await cachedJson<GBVolume>("googlebooks", `volume:${externalId}`, TTL_DETAIL, () =>
      fetchJson<GBVolume>(url, { provider: "googlebooks" }),
    );
    const info = volume.volumeInfo ?? {};
    const isbn10 = info.industryIdentifiers?.find((i) => i.type === "ISBN_10")?.identifier;
    const isbn13 = info.industryIdentifiers?.find((i) => i.type === "ISBN_13")?.identifier;
    return {
      provider: "googlebooks",
      externalId,
      type: type !== "book" ? type : classifyBookType(info.categories),
      title: info.title ?? "未命名",
      originalTitle: info.subtitle,
      summary: info.description,
      coverUrl: httpsify(info.imageLinks?.thumbnail || info.imageLinks?.large),
      releaseDate: toISODate(info.publishedDate),
      year: yearOfDate(info.publishedDate),
      genres: info.categories,
      languages: info.language ? [info.language] : undefined,
      externalRating: info.averageRating
        ? { googlebooks: info.averageRating, googlebooksVotes: info.ratingsCount ?? 0 }
        : undefined,
      metadata: {
        googleBooksId: volume.id,
        printType: info.printType,
        maturityRating: info.maturityRating,
        isbn10,
        isbn13,
      },
      people: (info.authors ?? []).map((name) => ({ name, role: "author" as const })),
      details: {
        book: {
          isbn10,
          isbn13,
          publisher: info.publisher,
          pageCount: info.pageCount,
          format: info.printType === "BOOK" ? "纸质" : undefined,
        },
      },
      url: `https://books.google.com/books?id=${volume.id}`,
    };
  },
};
