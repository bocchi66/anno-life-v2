import type { MediaType, ProviderId } from "@/db/schema";

export interface NormalizedPerson {
  name: string;
  role: "director" | "author" | "writer" | "studio" | "cast" | "composer" | "producer" | string;
  character?: string;
  imageUrl?: string;
}

export interface NormalizedEpisode {
  season: number;
  episode: number;
  title?: string;
  airDate?: string;
  runtimeMin?: number;
}

export interface NormalizedDetails {
  game?: {
    platforms?: string[];
    developers?: string[];
    publishers?: string[];
    steamAppid?: number;
    achievementsTotal?: number;
    hltbMainHours?: number;
  };
  video?: {
    runtimeMin?: number;
    seasonsCount?: number;
    episodesCount?: number;
    status?: string;
    studio?: string[];
    network?: string[];
    seasonYear?: number;
    season?: string;
  };
  book?: {
    isbn10?: string;
    isbn13?: string;
    publisher?: string;
    pageCount?: number;
    format?: string;
    series?: string;
    seriesIndex?: number;
  };
  episodes?: NormalizedEpisode[];
}

export interface NormalizedItem {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  title: string;
  originalTitle?: string;
  aliases?: string[];
  coverUrl?: string;
  backdropUrl?: string;
  summary?: string;
  releaseDate?: string;
  year?: number;
  genres?: string[];
  countries?: string[];
  languages?: string[];
  externalRating?: Record<string, number | string>;
  metadata?: Record<string, unknown>;
  details?: NormalizedDetails;
  people?: NormalizedPerson[];
  url?: string;
  raw?: unknown;
}

export interface SearchResult {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  /** Original upstream media type when it differs from the library type. */
  sourceType?: "movie" | "tv";
  title: string;
  originalTitle?: string;
  year?: number;
  coverUrl?: string;
  summary?: string;
  externalRating?: Record<string, number | string>;
  url?: string;
  alreadyInLibrary?: boolean;
}

export interface ProviderSearchOptions {
  year?: number;
  limit?: number;
  signal?: AbortSignal;
  /** Restrict a multi-type provider to one media type. */
  type?: MediaType;
}

export interface MetadataProvider {
  id: ProviderId;
  label: string;
  supports: MediaType[];
  requiresKey: boolean;
  configured(): Promise<boolean>;
  search(query: string, type: MediaType, opts?: ProviderSearchOptions): Promise<SearchResult[]>;
  /** Search several media types in one go (e.g. movie + tv + documentary). */
  searchAll?(
    query: string,
    types: MediaType[],
    opts?: ProviderSearchOptions,
  ): Promise<SearchResult[]>;
  getDetail(
    externalId: string,
    type: MediaType,
    sourceType?: "movie" | "tv",
  ): Promise<NormalizedItem>;
}

export interface ImportedEntry {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  title: string;
  totalTimeMin?: number;
  lastPlayedAt?: Date;
  status?: string;
  rating?: number;
  progress?: number;
  progressTotal?: number;
  coverUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface LibraryImporter {
  id: string;
  label: string;
  fetchLibrary(account: { externalUserId: string; settings?: Record<string, unknown> }): AsyncIterable<ImportedEntry>;
}
