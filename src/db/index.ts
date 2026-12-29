import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { migrate as migrateNodePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";
import {
  getPerfBucket,
  invalidatePageSnapshots,
  isMutatingSql,
  resetPerfCachesForDb,
} from "@/lib/perf-cache";

/**
 * Two database drivers are supported:
 *  - PostgreSQL via DATABASE_URL (production / docker compose)
 *  - PGlite (embedded PostgreSQL compiled to WASM) for zero-setup local use
 * Both share the exact same Drizzle schema and SQL migrations.
 */
export type DB = PgDatabase<any, typeof schema>;

const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle");

const globalForDb = globalThis as unknown as {
  __anonDb?: Promise<DB>;
  __anonPool?: Pool;
  __anonPglite?: PGlite;
};

function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL?.trim() || undefined;
}

async function normalizeLegacyGameStatuses(db: DB): Promise<void> {
  const probe = await db.execute(sql`
    SELECT 1
    FROM "entries" e
    INNER JOIN "items" i ON i."id" = e."item_id"
    WHERE i."type" = 'game' AND e."status" IN ('wishlist', 'on_hold')
    LIMIT 1
  `);
  if (!probe.rows || probe.rows.length === 0) return;

  await db.execute(sql`
    UPDATE "entries"
    SET "status" = 'planned'
    WHERE "status" = 'wishlist'
      AND "item_id" IN (SELECT "id" FROM "items" WHERE "type" = 'game')
  `);
  await db.execute(sql`
    UPDATE "entries"
    SET "status" = 'long_term'
    WHERE "status" = 'on_hold'
      AND "item_id" IN (SELECT "id" FROM "items" WHERE "type" = 'game')
  `);
}

async function createDb(): Promise<DB> {
  const url = databaseUrl();
  let dbRef: DB | undefined;
  const logger = {
    logQuery(query: string) {
      if (dbRef && isMutatingSql(query)) {
        invalidatePageSnapshots(dbRef);
      }
    },
  };

  if (url) {
    const pool = new Pool({
      connectionString: url,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    globalForDb.__anonPool = pool;
    const db = drizzleNodePg(pool, { schema, logger });
    if (fs.existsSync(MIGRATIONS_DIR)) {
      await migrateNodePg(db, { migrationsFolder: MIGRATIONS_DIR });
    }
    await normalizeLegacyGameStatuses(db as unknown as DB);
    dbRef = db as unknown as DB;
    getPerfBucket(dbRef, true);
    return dbRef;
  }

  const rawDataDir =
    process.env.PGLITE_DATA_DIR?.trim() ||
    (process.env.VITEST ? "memory://" : ".data/pglite");
  let client: PGlite;
  if (rawDataDir === "memory://") {
    client = new PGlite({ extensions: { pg_trgm } });
  } else {
    const dataDir = path.resolve(process.cwd(), rawDataDir);
    fs.mkdirSync(dataDir, { recursive: true });
    client = new PGlite(dataDir, { extensions: { pg_trgm } });
  }
  globalForDb.__anonPglite = client;
  const db = drizzlePglite(client, { schema, logger });
  if (fs.existsSync(MIGRATIONS_DIR)) {
    await migratePglite(db, { migrationsFolder: MIGRATIONS_DIR });
  }
  await normalizeLegacyGameStatuses(db as unknown as DB);
  dbRef = db as unknown as DB;
  getPerfBucket(dbRef, true);
  return dbRef;
}

export function getDb(): Promise<DB> {
  if (!globalForDb.__anonDb) {
    globalForDb.__anonDb = createDb().catch((err) => {
      globalForDb.__anonDb = undefined;
      throw err;
    });
  }
  return globalForDb.__anonDb;
}

export async function closeDb(): Promise<void> {
  const existingDb = globalForDb.__anonDb ? await globalForDb.__anonDb.catch(() => undefined) : undefined;
  resetPerfCachesForDb(existingDb);
  await globalForDb.__anonPool?.end();
  await globalForDb.__anonPglite?.close();
  globalForDb.__anonDb = undefined;
  globalForDb.__anonPglite = undefined;
  globalForDb.__anonPool = undefined;
}

export { schema };
