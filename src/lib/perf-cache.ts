import type { SectionKey } from "@/lib/media";

export interface FacetsData {
  years: number[];
  countries: Array<{ name: string; value: number }>;
  genres: Array<{ name: string; value: number }>;
  ratings: Array<{ value: number; count: number }>;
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
}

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
  };
}

export function getPerfBucket(db: object, isDefaultDb = false): CacheBucket {
  const store = getStore();
  if (isDefaultDb) store.defaultDb = db;
  let bucket = store.buckets.get(db);
  if (!bucket) {
    bucket = createBucket();
    store.buckets.set(db, bucket);
  }
  return bucket;
}

function resolveBucketForInvalidation(db?: object): CacheBucket | null {
  const store = getStore();
  const target = db ?? store.defaultDb;
  if (!target) return null;
  return store.buckets.get(target) ?? null;
}

export function invalidateSettingsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.settingsGen += 1;
  bucket.allSettings = undefined;
}

export function invalidateTaskCountsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.workbenchCountsGen += 1;
  bucket.openTasksCount = undefined;
}

export function invalidateMemoCountsCache(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.workbenchCountsGen += 1;
  bucket.unarchivedMemosCount = undefined;
}

export function invalidateArchiveCaches(db?: object): void {
  const bucket = resolveBucketForInvalidation(db);
  if (!bucket) return;
  bucket.statusCountsGen += 1;
  bucket.statusCounts = undefined;
  bucket.facetsGen += 1;
  bucket.libraryFacets.clear();
}

export function resetPerfCachesForDb(db?: object): void {
  const store = getStore();
  const target = db ?? store.defaultDb;
  if (target) {
    store.buckets.delete(target);
    if (store.defaultDb === target) store.defaultDb = null;
  }
}
