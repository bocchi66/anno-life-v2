import type { MediaType, ProviderId } from "@/db/schema";
import type { MetadataProvider, SearchResult } from "./types";
import { tmdbProvider } from "./tmdb";
import { bangumiProvider } from "./bangumi";
import { openLibraryProvider } from "./openlibrary";
import { googleBooksProvider } from "./googlebooks";
import { steamProvider } from "./steam";
import { igdbProvider } from "./igdb";
import { anilistProvider } from "./anilist";

export const PROVIDERS: Record<ProviderId, MetadataProvider | undefined> = {
  steam: steamProvider,
  igdb: igdbProvider,
  rawg: undefined,
  tmdb: tmdbProvider,
  bangumi: bangumiProvider,
  anilist: anilistProvider,
  openlibrary: openLibraryProvider,
  googlebooks: googleBooksProvider,
  imdb: undefined,
  isbn13: undefined,
  manual: undefined,
};

/**
 * Provider preference per media type. The first provider in the list is the
 * "primary source": when two results describe the same work it wins and the
 * others are kept as alternate sources.
 */
export const PROVIDER_ORDER: Record<MediaType, ProviderId[]> = {
  game: ["steam", "igdb"],
  movie: ["tmdb"],
  tv: ["tmdb"],
  documentary: ["tmdb"],
  anime_series: ["tmdb", "bangumi"],
  anime_movie: ["tmdb", "bangumi"],
  book: ["bangumi", "googlebooks", "openlibrary"],
  light_novel: ["bangumi", "googlebooks", "openlibrary"],
  essay: ["bangumi", "googlebooks", "openlibrary"],
  knowledge: ["bangumi", "googlebooks", "openlibrary"],
  comic: ["bangumi", "googlebooks", "openlibrary"],
};

export function getProvider(id: ProviderId): MetadataProvider | undefined {
  return PROVIDERS[id];
}

export function providersForType(type: MediaType): MetadataProvider[] {
  return providersForTypes([type]);
}

/** Union of providers for a media-type group, e.g. movie + tv + documentary. */
export function providersForTypes(types: MediaType[]): MetadataProvider[] {
  const ids = new Set<ProviderId>();
  for (const type of types) {
    for (const id of PROVIDER_ORDER[type]) ids.add(id);
  }

  const providers: MetadataProvider[] = [];
  for (const id of ids) {
    const provider = PROVIDERS[id];
    if (provider && provider.supports.some((supported) => types.includes(supported))) {
      providers.push(provider);
    }
  }
  return providers;
}

export interface MergedSearchResult extends SearchResult {
  sources: Array<{ provider: ProviderId; externalId: string }>;
}

export interface ProviderStatus {
  provider: ProviderId;
  label: string;
  configured: boolean;
}

function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/[\s\-_:：·・,，.。!！?？'"“”‘’()（）[\]【】「」『』~～]/g, "")
    .replace(/^(the|a|an)/, "");
}

function sameWork(a: MergedSearchResult, b: SearchResult): boolean {
  if (normalizeTitle(a.title) !== normalizeTitle(b.title)) {
    // allow original-title matches
    const altA = a.originalTitle ? normalizeTitle(a.originalTitle) : "";
    const altB = b.originalTitle ? normalizeTitle(b.originalTitle) : "";
    if (!altA || altA !== normalizeTitle(b.title)) {
      if (!altB || normalizeTitle(a.title) !== altB) return false;
    }
  }
  if (a.year && b.year && Math.abs(a.year - b.year) > 1) return false;
  return true;
}

export async function providerStatuses(type: MediaType): Promise<ProviderStatus[]> {
  return providerStatusesForTypes([type]);
}

export async function providerStatusesForTypes(types: MediaType[]): Promise<ProviderStatus[]> {
  const providers = providersForTypes(types);
  return Promise.all(
    providers.map(async (provider) => ({
      provider: provider.id,
      label: provider.label,
      configured: await provider.configured().catch(() => false),
    })),
  );
}

export interface SearchAllResult {
  results: MergedSearchResult[];
  errors: Array<{ provider: ProviderId; label: string; message: string }>;
  statuses: ProviderStatus[];
}

function mergeResults(results: SearchResult[], merged: MergedSearchResult[]): void {
  for (const result of results) {
    const existing = merged.find((m) => sameWork(m, result));
    if (existing) {
      if (!existing.sources.some((s) => s.provider === result.provider)) {
        existing.sources.push({ provider: result.provider, externalId: result.externalId });
      }
      if (!existing.coverUrl && result.coverUrl) existing.coverUrl = result.coverUrl;
      if (!existing.summary && result.summary) existing.summary = result.summary;
      if (!existing.year && result.year) existing.year = result.year;
      if (!existing.sourceType && result.sourceType) existing.sourceType = result.sourceType;
    } else {
      merged.push({
        ...result,
        sources: [{ provider: result.provider, externalId: result.externalId }],
      });
    }
  }
}

/**
 * Search a whole board at once. TMDB / Bangumi / AniList answer with their
 * native "all formats" endpoint, so requesting 影视 searches movies, series and
 * documentaries in a single request instead of three filtered searches.
 */
export async function searchAllTypes(
  types: MediaType[],
  query: string,
  opts?: { limit?: number; providers?: ProviderId[] },
): Promise<SearchAllResult> {
  const uniqueTypes = [...new Set(types)];
  const providers = providersForTypes(uniqueTypes).filter(
    (p) => !opts?.providers?.length || opts.providers.includes(p.id),
  );

  const settled = await Promise.allSettled(
    providers.map(async (provider) => {
      const supportedTypes = uniqueTypes.filter((type) => provider.supports.includes(type));
      const results = provider.searchAll
        ? await provider.searchAll(query, uniqueTypes, { limit: opts?.limit ?? 20 })
        : (
            await Promise.all(
              supportedTypes.map((type) => provider.search(query, type, { limit: opts?.limit ?? 20 })),
            )
          ).flat();
      return {
        provider,
        configured: await provider.configured().catch(() => false),
        results,
      };
    }),
  );

  const merged: MergedSearchResult[] = [];
  const errors: SearchAllResult["errors"] = [];
  const statuses: ProviderStatus[] = [];

  for (let index = 0; index < settled.length; index += 1) {
    const outcome = settled[index];
    const provider = providers[index];
    if (outcome.status === "rejected") {
      // A network failure does not mean the provider is unconfigured. Re-check
      // the credentials so the UI keeps showing the right state.
      const configured = await provider.configured().catch(() => false);
      statuses.push({ provider: provider.id, label: provider.label, configured });
      errors.push({
        provider: provider.id,
        label: provider.label,
        message: outcome.reason instanceof Error ? outcome.reason.message : "搜索失败",
      });
      continue;
    }

    const { configured, results } = outcome.value;
    statuses.push({ provider: provider.id, label: provider.label, configured });
    if (!results.length) continue;
    mergeResults(results, merged);
  }

  return { results: merged, errors, statuses };
}

export async function searchAll(
  type: MediaType,
  query: string,
  opts?: { limit?: number; providers?: ProviderId[] },
): Promise<SearchAllResult> {
  return searchAllTypes([type], query, opts);
}
