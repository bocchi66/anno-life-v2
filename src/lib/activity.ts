import { and, count, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Entry, Item, LogEntry, MediaType } from "@/db/schema";
import { SECTIONS, type SectionKey } from "@/lib/media";

export interface ActivityRow {
  log: LogEntry;
  entry: Entry;
  item: Item;
}

export interface ActivityQuery {
  section?: SectionKey;
  type?: MediaType;
  kind?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export async function listActivity(params: ActivityQuery = {}): Promise<{
  rows: ActivityRow[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const db = await getDb();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 24));

  const conditions: SQL[] = [];
  const types = params.type ? [params.type] : params.section ? SECTIONS[params.section].types : undefined;
  if (types?.length) conditions.push(inArray(schema.items.type, types));
  if (params.kind) conditions.push(eq(schema.logs.kind, params.kind as LogEntry["kind"]));
  if (params.from) conditions.push(gte(schema.logs.occurredAt, new Date(params.from)));
  if (params.to) conditions.push(lt(schema.logs.occurredAt, new Date(params.to)));
  const where = conditions.length ? and(...conditions) : undefined;

  const [[{ value: total }], rows] = await Promise.all([
    db
      .select({ value: count() })
      .from(schema.logs)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(where),
    db
      .select({ log: schema.logs, entry: schema.entries, item: schema.items })
      .from(schema.logs)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(where)
      .orderBy(desc(schema.logs.occurredAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);

  return { rows, total, page, pageSize };
}

export async function entryLogs(entryId: string, limit = 100) {
  const db = await getDb();
  return db
    .select()
    .from(schema.logs)
    .where(eq(schema.logs.entryId, entryId))
    .orderBy(desc(schema.logs.occurredAt))
    .limit(limit);
}

export async function activityStreak(year: number) {
  const db = await getDb();
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const rows = await db
    .select({ date: sql<string>`to_char(${schema.logs.occurredAt}, 'YYYY-MM-DD')` })
    .from(schema.logs)
    .where(and(gte(schema.logs.occurredAt, start), lt(schema.logs.occurredAt, end)))
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  const dates = rows.map((r) => r.date).sort();
  let best = 0;
  let current = 0;
  let previous: Date | null = null;
  for (const date of dates) {
    const d = new Date(`${date}T00:00:00Z`);
    if (previous && (d.getTime() - previous.getTime()) / 86400000 === 1) current += 1;
    else current = 1;
    best = Math.max(best, current);
    previous = d;
  }
  return { days: dates.length, best };
}
