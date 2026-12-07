import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Response cache backed by `provider_cache`.
 * Expired entries are kept around for one "stale-if-error" fallback so a
 * temporary provider outage doesn't blank out the whole page.
 */
export async function cachedJson<T>(
  provider: string,
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const db = await getDb();
  const now = new Date();
  try {
    const fresh = await db
      .select()
      .from(schema.providerCache)
      .where(
        and(
          eq(schema.providerCache.provider, provider),
          eq(schema.providerCache.requestKey, key),
          gt(schema.providerCache.expiresAt, now),
        ),
      )
      .limit(1);
    if (fresh[0]) return fresh[0].response as T;
  } catch {
    // cache table unavailable: fall through to the network
  }

  try {
    const value = await loader();
    db.insert(schema.providerCache)
      .values({
        provider,
        requestKey: key,
        response: value as unknown as Record<string, unknown>,
        expiresAt: new Date(Date.now() + ttlMs),
      })
      .onConflictDoUpdate({
        target: [schema.providerCache.provider, schema.providerCache.requestKey],
        set: { response: value as unknown as Record<string, unknown>, expiresAt: new Date(Date.now() + ttlMs) },
      })
      .catch(() => undefined);
    return value;
  } catch (error) {
    try {
      const stale = await db
        .select()
        .from(schema.providerCache)
        .where(
          and(
            eq(schema.providerCache.provider, provider),
            eq(schema.providerCache.requestKey, key),
          ),
        )
        .limit(1);
      if (stale[0]) return stale[0].response as T;
    } catch {
      // ignore
    }
    throw error;
  }
}
