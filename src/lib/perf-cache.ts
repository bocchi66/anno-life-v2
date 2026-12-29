import type { SectionKey } from "@/lib/media";

export interface FacetsData {
  years: number[];
  countries: Array<{ name: string; value: number }>;
  genres: Array<{ name: string; value: number }>;
  ratings: Array<{ value: number; count: number }>;
}

export interface TimedCacheEntry<T> {
  gen: number;
  value: T;
  expiresAt: number;
}

export interface CacheBucket {
  settingsGen: number;
  allSettings?: Map<string, unknown>;
  statusCountsGen: number;
  statusCounts?: Record<SectionKey, Record<string, number>>;
  workbenchCountsGen: number;
  openTasksCount?: number;
  unarchivedMemosCount?: number;
  facetsGen: number;
  libraryFacets: Map<SectionKey, FacetsData>;
  dataGen: number;
  suppressCacheUntil: number;
  pageSnapshots: Map<string, TimedCacheEntry<unknown>>;
  inFlightSnapshots: Map<string, Promise<unknown>>;
}

const MAX_PAGE_SNAPSHOTS = 64;
const PERF_CACHE_SYM = Symbol.for("anon.perfCache");

interface GlobalPerfStore {
  buckets: WeakMap<object, CacheBucket>;
  defaultDb: object | null;
}

function getStore(): GlobalPerfStore {
  const g = globalThis as unknown as Record<symbol, GlobalPerfStore | undefined>;
  if (!g[PERF_CACHE_SYM]) {
    g[PERF_CACHE_SYM] = {
      buckets: new WeakMap<object, CacheBucket>(),
      defaultDb: null,
    };
  }
  return g[PERF_CACHE_SYM]!;
}

function createBucket(): CacheBucket {
  return {
    settingsGen: 0,
    statusCountsGen: 0,
    workbenchCountsGen: 0,
    facetsGen: 0,
    libraryFacets: new Map(),
    dataGen: 0,
    suppressCacheUntil: 0,
    pageSnapshots: new Map(),
    inFlightSnapshots: new Map(),
  };
}

function ensureBucketShape(bucket: CacheBucket): CacheBucket {
  if (!bucket.libraryFacets) bucket.libraryFacets = new Map();
  if (typeof bucket.dataGen !== "number") bucket.dataGen = 0;
  if (typeof bucket.suppressCacheUntil !== "number") bucket.suppressCacheUntil = 0;
  if (!bucket.pageSnapshots) bucket.pageSnapshots = new Map();
  if (!bucket.inFlightSnapshots) bucket.inFlightSnapshots = new Map();
  return bucket;
}

export function getPerfBucket(db: object, isDefaultDb = false): CacheBucket {
  const store = getStore();
  if (isDefaultDb) store.defaultDb = db;
  let bucket = store.buckets.get(db);
  if (!bucket) {
    bucket = createBucket();
    store.buckets.set(db, bucket);
  }
  return ensureBucketShape(bucket);
}

function resolveBucketForInvalidation(db?: object): CacheBucket | null {
  const store = getStore();
  const target = db ?? store.defaultDb;
  if (!target) return null;
  const bucket = store.buckets.get(target);
  return bucket ? ensureBucketShape(bucket) : null;
}

export function isMutatingSql(query: string): boolean {
  return /^\s*(?:with\b[\s\S]*?)?\b(insert|update|delete|truncate)\b/i.test(query);
}

export function invalidatePageSnapshots(db?: object, suppressMs = 250): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.dataGen += 1;
  bucket.pageSnapshots.clear();
  bucket.inFlightSnapshots.clear();
  if (suppressMs > 0) {
    bucket.suppressCacheUntil = Math.max(bucket.suppressCacheUntil, Date.now() + suppressMs);
  }
}

export async function getOrLoadPageSnapshot<T>(
  db: object,
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  isDefaultDb = false,
): Promise<T> {
  const bucket = getPerfBucket(db, isDefaultDb);
  const now = Date.now();
  const existing = bucket.pageSnapshots.get(key) as TimedCacheEntry<T> | undefined;

  if (
    existing &&
    existing.gen === bucket.dataGen &&
    now < existing.expiresAt &&
    now >= bucket.suppressCacheUntil
  ) {
    return existing.value;
  }

  // Within the short post-write suppression window, bypass caching so concurrent reads never
  // populate stale snapshots ahead of transaction commit/visibility.
  if (now < bucket.suppressCacheUntil) {
    return loader();
  }

  const genBefore = bucket.dataGen;
  const flightKey = `${genBefore}:${key}`;
  const inFlight = bucket.inFlightSnapshots.get(flightKey) as Promise<T> | undefined;
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      const value = await loader();
      if (bucket.dataGen === genBefore && Date.now() >= bucket.suppressCacheUntil) {
        if (!bucket.pageSnapshots.has(key) && bucket.pageSnapshots.size >= MAX_PAGE_SNAPSHOTS) {
          const oldestKey = bucket.pageSnapshots.keys().next().value;
          if (oldestKey !== undefined) bucket.pageSnapshots.delete(oldestKey);
        }
        bucket.pageSnapshots.set(key, {
          gen: genBefore,
          value,
          expiresAt: Date.now() + ttlMs,
        });
      }
      return value;
    } finally {
      bucket.inFlightSnapshots.delete(flightKey);
    }
  })();

  bucket.inFlightSnapshots.set(flightKey, promise);
  return promise;
}

export function invalidateSettingsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.settingsGen += 1;
  bucket.allSettings = undefined;
  invalidatePageSnapshots(db);
}

export function invalidateTaskCountsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.workbenchCountsGen += 1;
  bucket.openTasksCount = undefined;
  invalidatePageSnapshots(db);
}

export function invalidateMemoCountsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.workbenchCountsGen += 1;
  bucket.unarchivedMemosCount = undefined;
  invalidatePageSnapshots(db);
}

export function invalidateArchiveCaches(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.statusCountsGen += 1;
  bucket.statusCounts = undefined;
  bucket.facetsGen += 1;
  bucket.libraryFacets.clear();
  invalidatePageSnapshots(db);
}

export function resetPerfCachesForDb(db?: object): void {
  const store = getStore();
  const target = db ?? store.defaultDb;
  if (target) {
    store.buckets.delete(target);
    if (store.defaultDb === target) store.defaultDb = null;
  }
}
