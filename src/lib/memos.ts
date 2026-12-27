import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Attachment, Document, MediaType, Memo } from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";
import { DOC_CATEGORIES } from "@/features/memos/types";

export { DOC_CATEGORIES };

export interface MemoAttachmentInfo {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
}

export interface MemoRelationInfo {
  id: string;
  relatedMemoId: string;
  relationType: string;
  direction: "outgoing" | "incoming";
  preview: string;
  createdAt: Date;
}

export interface MemoLinkedItemInfo {
  id: string;
  title: string;
  type: MediaType;
}

export interface MemoHydrated extends Memo {
  attachments: MemoAttachmentInfo[];
  relations: MemoRelationInfo[];
  linkedItem: MemoLinkedItemInfo | null;
}

export interface MemoFilterOptions {
  tag?: string;
  date?: string;
  q?: string;
  archived?: boolean;
  hasAttachments?: boolean;
  page?: number;
  pageSize?: number;
}

export interface MemoStatsResult {
  total: number;
  archived: number;
  streakDays: number;
  tagCounts: Array<{ tag: string; count: number }>;
  heatmap: Array<{ date: string; count: number }>;
}

const TAG_RE = /(?:^|[\s(（【\[,，;；:：])#([\p{L}\p{N}_][\p{L}\p{N}_/-]{0,48})/gu;

/**
 * Extract normalized #tags (including #parent/child) from Markdown content,
 * ignoring code blocks and URL fragments.
 */
export function extractTagsFromContent(content: string): string[] {
  const cleaned = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/https?:\/\/\S+/gi, " ");

  const seen = new Set<string>();
  const result: string[] = [];
  for (const match of cleaned.matchAll(TAG_RE)) {
    const raw = (match[1] ?? "").replace(/^\/+|\/+$/g, "");
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    result.push(raw);
  }
  return result;
}

export function mergeMemoTags(content: string, explicitTags?: string[]): string[] {
  const fromContent = extractTagsFromContent(content);
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const tag of [...fromContent, ...(explicitTags ?? [])]) {
    const norm = tag.replace(/^#+/, "").replace(/^\/+|\/+$/g, "").trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    merged.push(norm);
  }
  return merged;
}

function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, "\\$&");
}

function toAttachmentInfo(row: Attachment): MemoAttachmentInfo {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    url: `/api/uploads/${row.id}`,
  };
}

async function hydrateMemos(memoRows: Memo[], db: DB): Promise<MemoHydrated[]> {
  if (memoRows.length === 0) return [];

  const memoIds = memoRows.map((m) => m.id);
  const allAttachmentIds = [...new Set(memoRows.flatMap((m) => m.attachmentIds ?? []))];
  const allItemIds = [
    ...new Set(memoRows.map((m) => m.linkedItemId).filter((id): id is string => Boolean(id))),
  ];

  const [attachmentRows, relationRows, itemRows] = await Promise.all([
    allAttachmentIds.length
      ? db.select().from(schema.attachments).where(inArray(schema.attachments.id, allAttachmentIds))
      : Promise.resolve([]),
    db
      .select()
      .from(schema.memoRelations)
      .where(
        or(
          inArray(schema.memoRelations.memoId, memoIds),
          inArray(schema.memoRelations.relatedMemoId, memoIds),
        ),
      )
      .orderBy(desc(schema.memoRelations.createdAt)),
    allItemIds.length
      ? db
          .select({ id: schema.items.id, title: schema.items.title, type: schema.items.type })
          .from(schema.items)
          .where(inArray(schema.items.id, allItemIds))
      : Promise.resolve([]),
  ]);

  const relatedIds = [
    ...new Set(
      relationRows.flatMap((r) => [r.memoId, r.relatedMemoId]).filter((id) => !memoIds.includes(id)),
    ),
  ];
  const extraRelatedMemos = relatedIds.length
    ? await db
        .select({ id: schema.memos.id, content: schema.memos.content })
        .from(schema.memos)
        .where(inArray(schema.memos.id, relatedIds))
    : [];

  const memoContentMap = new Map<string, string>();
  for (const m of memoRows) memoContentMap.set(m.id, m.content);
  for (const m of extraRelatedMemos) memoContentMap.set(m.id, m.content);

  const attachmentMap = new Map(attachmentRows.map((a) => [a.id, toAttachmentInfo(a)]));
  const itemMap = new Map<string, MemoLinkedItemInfo>(itemRows.map((i) => [i.id, i]));

  const relationsByMemo = new Map<string, MemoRelationInfo[]>();
  for (const rel of relationRows) {
    if (memoIds.includes(rel.memoId)) {
      const targetContent = memoContentMap.get(rel.relatedMemoId) ?? "";
      const list = relationsByMemo.get(rel.memoId) ?? [];
      list.push({
        id: rel.id,
        relatedMemoId: rel.relatedMemoId,
        relationType: rel.relationType,
        direction: "outgoing",
        preview: targetContent.replace(/\s+/g, " ").trim().slice(0, 80),
        createdAt: rel.createdAt,
      });
      relationsByMemo.set(rel.memoId, list);
    }
    if (memoIds.includes(rel.relatedMemoId)) {
      const sourceContent = memoContentMap.get(rel.memoId) ?? "";
      const list = relationsByMemo.get(rel.relatedMemoId) ?? [];
      list.push({
        id: rel.id,
        relatedMemoId: rel.memoId,
        relationType: rel.relationType,
        direction: "incoming",
        preview: sourceContent.replace(/\s+/g, " ").trim().slice(0, 80),
        createdAt: rel.createdAt,
      });
      relationsByMemo.set(rel.relatedMemoId, list);
    }
  }

  return memoRows.map((memo) => ({
    ...memo,
    attachments: (memo.attachmentIds ?? [])
      .map((id) => attachmentMap.get(id))
      .filter((a): a is MemoAttachmentInfo => Boolean(a)),
    relations: relationsByMemo.get(memo.id) ?? [],
    linkedItem: memo.linkedItemId ? (itemMap.get(memo.linkedItemId) ?? null) : null,
  }));
}

export async function listMemosWithRelations(
  filters: MemoFilterOptions = {},
  dbOverride?: DB,
): Promise<{ rows: MemoHydrated[]; total: number; page: number; pageSize: number }> {
  const db = dbOverride ?? (await getDb());
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 30));
  const archived = filters.archived ?? false;

  const conditions = [eq(schema.memos.archived, archived)];

  if (filters.tag?.trim()) {
    const t = filters.tag.trim();
    const prefix = `${escapeLike(t)}/%`;
    conditions.push(
      sql`(${t} = ANY(${schema.memos.tags}) OR EXISTS (SELECT 1 FROM unnest(${schema.memos.tags}) AS tag_item WHERE tag_item LIKE ${prefix}))`,
    );
  }

  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    const start = new Date(`${filters.date}T00:00:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    conditions.push(gte(schema.memos.createdAt, start));
    conditions.push(lt(schema.memos.createdAt, end));
  }

  if (filters.hasAttachments) {
    conditions.push(sql`cardinality(${schema.memos.attachmentIds}) > 0`);
  }

  if (filters.q?.trim()) {
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(ilike(schema.memos.content, pattern));
  }

  const where = and(...conditions);

  const [[{ value: total }], memoRows] = await Promise.all([
    db.select({ value: count() }).from(schema.memos).where(where),
    db
      .select()
      .from(schema.memos)
      .where(where)
      .orderBy(desc(schema.memos.pinned), desc(schema.memos.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);

  const rows = await hydrateMemos(memoRows, db);
  return { rows, total, page, pageSize };
}

export async function getMemoWithRelations(
  id: string,
  dbOverride?: DB,
): Promise<MemoHydrated | null> {
  const db = dbOverride ?? (await getDb());
  const [memo] = await db.select().from(schema.memos).where(eq(schema.memos.id, id)).limit(1);
  if (!memo) return null;
  const [hydrated] = await hydrateMemos([memo], db);
  return hydrated ?? null;
}

function addDaysYmdLocal(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export async function getMemoStats(dbOverride?: DB): Promise<MemoStatsResult> {
  const db = dbOverride ?? (await getDb());
  const [activeRows, [{ value: archived }]] = await Promise.all([
    db
      .select({ tags: schema.memos.tags, createdAt: schema.memos.createdAt })
      .from(schema.memos)
      .where(eq(schema.memos.archived, false)),
    db
      .select({ value: count() })
      .from(schema.memos)
      .where(eq(schema.memos.archived, true)),
  ]);

  const tagMap = new Map<string, number>();
  const dayMap = new Map<string, number>();

  for (const row of activeRows) {
    for (const tag of row.tags ?? []) {
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }
    const day = toDateOnly(row.createdAt);
    if (day) dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
  }

  const today = todayISO();
  const heatmap: Array<{ date: string; count: number }> = [];
  for (let i = 83; i >= 0; i -= 1) {
    const date = addDaysYmdLocal(today, -i);
    heatmap.push({ date, count: dayMap.get(date) ?? 0 });
  }

  let streakDays = 0;
  let cursor = dayMap.has(today) ? today : addDaysYmdLocal(today, -1);
  while (dayMap.has(cursor)) {
    streakDays += 1;
    cursor = addDaysYmdLocal(cursor, -1);
  }

  const tagCounts = [...tagMap.entries()]
    .map(([tag, tagCount]) => ({ tag, count: tagCount }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-CN"));

  return {
    total: activeRows.length,
    archived,
    streakDays,
    tagCounts,
    heatmap,
  };
}

export async function listDocuments(
  filters: { category?: string; q?: string; archived?: boolean } = {},
  dbOverride?: DB,
): Promise<Document[]> {
  const db = dbOverride ?? (await getDb());
  const conditions = [eq(schema.documents.archived, filters.archived ?? false)];
  if (filters.category?.trim()) {
    conditions.push(eq(schema.documents.category, filters.category.trim()));
  }
  if (filters.q?.trim()) {
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(
      or(ilike(schema.documents.title, pattern), ilike(schema.documents.content, pattern))!,
    );
  }

  return db
    .select()
    .from(schema.documents)
    .where(and(...conditions))
    .orderBy(desc(schema.documents.pinned), desc(schema.documents.updatedAt), asc(schema.documents.title));
}

export async function getDocumentById(id: string, dbOverride?: DB): Promise<Document | null> {
  const db = dbOverride ?? (await getDb());
  const [doc] = await db
    .select()
    .from(schema.documents)
    .where(eq(schema.documents.id, id))
    .limit(1);
  return doc ?? null;
}
