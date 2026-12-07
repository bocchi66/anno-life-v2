import type { MediaType } from "@/db/schema";
import type { MetadataProvider, NormalizedItem, SearchResult } from "./types";
import { fetchJson, toISODate, yearOfDate } from "./http";
import { acquireToken } from "./rate-limit";
import { cachedJson } from "./cache";
import { classifyBookType } from "@/lib/comic";

const BASE = "https://openlibrary.org";
const TTL_SEARCH = 1000 * 60 * 60 * 24;
const TTL_DETAIL = 1000 * 60 * 60 * 24 * 14;

interface OlDoc {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  isbn?: string[];
  language?: string[];
  edition_count?: number;
  subject?: string[];
  publisher?: string[];
}

interface OlSearch {
  docs?: OlDoc[];
  numFound?: number;
}

interface OlWork {
  key: string;
  title: string;
  description?: string | { value: string };
  subjects?: string[];
  first_publish_date?: string;
  covers?: number[];
  authors?: Array<{ author?: { key: string }; type?: { key: string } }>;
}

interface OlEdition {
  key: string;
  title: string;
  works?: Array<{ key: string }>;
  authors?: Array<{ key: string }>;
  by_statement?: string;
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  isbn_10?: string[];
  isbn_13?: string[];
  covers?: number[];
  languages?: Array<{ key: string }>;
  physical_format?: string;
}

interface OlAuthor {
  name: string;
  personal_name?: string;
  photos?: number[];
}

function coverUrl(coverId?: number) {
  return coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : undefined;
}

function filterByTypes(results: SearchResult[], types: string[]): SearchResult[] {
  if (!types.length) return results;
  return results.filter((result) => types.includes(result.type));
}

function descriptionOf(work: OlWork): string | undefined {
  if (!work.description) return undefined;
  return typeof work.description === "string" ? work.description : work.description.value;
}

function mapSearch(doc: OlDoc): SearchResult {
  return {
    provider: "openlibrary",
    externalId: doc.key.replace("/works/", ""),
    type: classifyBookType(doc.subject),
    title: doc.title,
    year: doc.first_publish_year,
    coverUrl: coverUrl(doc.cover_i),
    externalRating: doc.edition_count ? { editions: doc.edition_count } : undefined,
    url: `${BASE}${doc.key}`,
  };
}

export const openLibraryProvider: MetadataProvider = {
  id: "openlibrary",
  label: "Open Library",
  supports: ["book", "light_novel", "essay", "knowledge", "comic"],
  requiresKey: false,

  async configured() {
    return true;
  },

  async search(query, type, opts) {
    if (query.trim().length < 3) return [];
    await acquireToken("openlibrary", 3, 3);
    const key = `search:v2:${query.trim().toLowerCase()}`;
    const data = await cachedJson<OlSearch>("openlibrary", key, TTL_SEARCH, () =>
      fetchJson<OlSearch>(
        `${BASE}/search.json?q=${encodeURIComponent(query)}&limit=20&fields=key,title,author_name,first_publish_year,cover_i,isbn,edition_count,subject`,
        { provider: "openlibrary" },
      ),
    );
    const results = (data.docs ?? []).slice(0, opts?.limit ?? 20).map(mapSearch);
    return filterByTypes(results, [type]);
  },

  async searchAll(query, types, opts) {
    if (query.trim().length < 3) return [];
    await acquireToken("openlibrary", 3, 3);
    const key = `search:v2:${query.trim().toLowerCase()}`;
    const data = await cachedJson<OlSearch>("openlibrary", key, TTL_SEARCH, () =>
      fetchJson<OlSearch>(
        `${BASE}/search.json?q=${encodeURIComponent(query)}&limit=20&fields=key,title,author_name,first_publish_year,cover_i,isbn,edition_count,subject`,
        { provider: "openlibrary" },
      ),
    );
    const results = (data.docs ?? []).slice(0, opts?.limit ?? 20).map(mapSearch);
    return filterByTypes(results, types);
  },

  async getDetail(externalId, type): Promise<NormalizedItem> {
    await acquireToken("openlibrary", 3, 3);
    const id = externalId.replace("/works/", "");
    const work = await cachedJson<OlWork>("openlibrary", `work:${id}`, TTL_DETAIL, () =>
      fetchJson<OlWork>(`${BASE}/works/${id}.json`, { provider: "openlibrary" }),
    );

    const authorKeys = (work.authors ?? [])
      .map((a) => a.author?.key)
      .filter(Boolean)
      .slice(0, 3) as string[];

    const authors = await Promise.all(
      authorKeys.map((key) =>
        cachedJson<OlAuthor>("openlibrary", `author:${key}`, TTL_DETAIL, () =>
          fetchJson<OlAuthor>(`${BASE}${key}.json`, { provider: "openlibrary" }),
        ).catch(() => null),
      ),
    );

    const coverId = work.covers?.find((c) => c > 0);
    return {
      provider: "openlibrary",
      externalId: id,
      type: type !== "book" ? type : classifyBookType(work.subjects),
      title: work.title,
      summary: descriptionOf(work),
      coverUrl: coverUrl(coverId),
      releaseDate: toISODate(work.first_publish_date),
      year: yearOfDate(work.first_publish_date),
      genres: (work.subjects ?? []).slice(0, 10),
      metadata: { openLibraryKey: work.key, subjects: work.subjects?.slice(0, 40) },
      people: authors.filter(Boolean).map((a) => ({ name: a!.name, role: "author" })),
      details: { book: {} },
      url: `${BASE}/works/${id}`,
    };
  },
};

export async function lookupIsbnOl(isbn: string): Promise<NormalizedItem | null> {
  const clean = isbn.replace(/[^0-9Xx]/g, "");
  if (clean.length !== 10 && clean.length !== 13) return null;

  try {
    const edition = await cachedJson<OlEdition>("openlibrary", `isbn:${clean}`, TTL_DETAIL, () =>
      fetchJson<OlEdition>(`${BASE}/isbn/${clean}.json`, { provider: "openlibrary" }),
    );

    const workKey = edition.works?.[0]?.key;
    let work: OlWork | null = null;
    if (workKey) {
      work = await cachedJson<OlWork>("openlibrary", `work:${workKey.replace("/works/", "")}`, TTL_DETAIL, () =>
        fetchJson<OlWork>(`${BASE}${workKey}.json`, { provider: "openlibrary" }),
      ).catch(() => null);
    }

    const authorNames: string[] = [];
    for (const ref of edition.authors?.slice(0, 3) ?? []) {
      const author = await fetchJson<OlAuthor>(`${BASE}${ref.key}.json`, { provider: "openlibrary" }).catch(
        () => null,
      );
      if (author?.name) authorNames.push(author.name);
    }

    return {
      provider: "openlibrary",
      externalId: workKey?.replace("/works/", "") || clean,
      type: classifyBookType(work?.subjects),
      title: edition.title,
      aliases: [work?.title].filter(Boolean) as string[],
      summary: work ? descriptionOf(work) : undefined,
      coverUrl: coverUrl(edition.covers?.[0]),
      releaseDate: toISODate(work?.first_publish_date) ?? toISODate(edition.publish_date),
      year: yearOfDate(work?.first_publish_date ?? edition.publish_date),
      genres: work?.subjects?.slice(0, 10),
      metadata: { isbn: clean, openLibraryKey: workKey, byStatement: edition.by_statement },
      people: authorNames.map((name) => ({ name, role: "author" })),
      details: {
        book: {
          isbn10: edition.isbn_10?.[0],
          isbn13: edition.isbn_13?.[0] ?? (clean.length === 13 ? clean : undefined),
          publisher: edition.publishers?.[0],
          pageCount: edition.number_of_pages,
          format: edition.physical_format,
        },
      },
      url: `${BASE}/isbn/${clean}`,
    };
  } catch {
    return null;
  }
}
