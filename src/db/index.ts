import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { migrate as migrateNodePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";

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

  if (url) {
    const pool = new Pool({ connectionString: url, max: 10 });
    globalForDb.__anonPool = pool;
    const db = drizzleNodePg(pool, { schema });
    if (fs.existsSync(MIGRATIONS_DIR)) {
      await migrateNodePg(db, { migrationsFolder: MIGRATIONS_DIR });
    }
    await normalizeLegacyGameStatuses(db as unknown as DB);
    return db as unknown as DB;
  }

  const dataDir = path.resolve(
    process.cwd(),
    process.env.PGLITE_DATA_DIR || ".data/pglite",
  );
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  globalForDb.__anonPglite = client;
  const db = drizzlePglite(client, { schema });
  if (fs.existsSync(MIGRATIONS_DIR)) {
    await migratePglite(db, { migrationsFolder: MIGRATIONS_DIR });
  }
  await normalizeLegacyGameStatuses(db as unknown as DB);
  return db as unknown as DB;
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
  await globalForDb.__anonPool?.end();
  await globalForDb.__anonPglite?.close();
  globalForDb.__anonDb = undefined;
  globalForDb.__anonPglite = undefined;
  globalForDb.__anonPool = undefined;
}

export { schema };
