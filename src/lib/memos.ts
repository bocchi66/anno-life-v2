import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Attachment, Document, MediaType, Memo } from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";
import { getPerfBucket, invalidateMemoCountsCache, invalidateSettingsCache } from "./perf-cache";
import {
  DEFAULT_DOC_CATEGORIES,
  MAX_DOC_CATEGORIES,
  normalizeDocCategoryName,
  resolveFallbackDocCategory,
} from "./doc-categories";
import { getDocCategories, saveDocCategories } from "./settings";
import {
  extractTagsFromContent,
  normalizeTagName,
  replaceTagInContent,
} from "./memo-tags";

export const DOC_CATEGORIES = DEFAULT_DOC_CATEGORIES;
export { DEFAULT_DOC_CATEGORIES, extractTagsFromContent };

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
  dayCounts: Record<string, number>;
}

export function mergeMemoTags(content: string, explicitTags?: string[]): string[] {
  const fromContent = extractTagsFromContent(content);
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const tag of [...fromContent, ...(explicitTags ?? [])]) {
    const norm = normalizeTagName(tag);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    merged.push(norm);
  }
  return merged;
}

export async function renameMemoTag(
  oldTagRaw: string,
  newTagRaw: string,
  dbOverride?: DB,
): Promise<{ updated: number; oldTag: string; newTag: string }> {
  const oldTag = normalizeTagName(oldTagRaw);
  const newTag = normalizeTagName(newTagRaw);
  if (!oldTag || !newTag) {
    throw new Error("标签名称不能为空且不能包含空格或 #");
  }
  if (oldTag === newTag) {
    return { updated: 0, oldTag, newTag };
  }

  const db = dbOverride ?? (await getDb());
  const prefix = `${escapeLike(oldTag)}/%`;

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.memos)
      .where(
        sql`(${oldTag} = ANY(${schema.memos.tags}) OR EXISTS (SELECT 1 FROM unnest(${schema.memos.tags}) AS tag_item WHERE tag_item LIKE ${prefix}))`,
      );

    const updates: Array<{ id: string; content: string; tags: string[] }> = [];
    for (const row of rows) {
      const nextContent = replaceTagInContent(row.content, oldTag, newTag);
      const mappedExplicit = (row.tags ?? [])
        .map((t) => {
          const norm = normalizeTagName(t);
          if (norm === oldTag) return newTag;
          if (norm.startsWith(`${oldTag}/`)) return `${newTag}${norm.slice(oldTag.length)}`;
          return norm;
        })
        .filter(Boolean);
      const nextTags = mergeMemoTags(nextContent, mappedExplicit);
      const tagsChanged =
        nextTags.length !== (row.tags ?? []).length ||
        nextTags.some((t, idx) => t !== (row.tags ?? [])[idx]);

      if (nextContent !== row.content || tagsChanged) {
        updates.push({ id: row.id, content: nextContent, tags: nextTags });
      }
    }

    const now = new Date();
    for (let i = 0; i < updates.length; i += 50) {
      const chunk = updates.slice(i, i + 50);
      await Promise.all(
        chunk.map((u) =>
          tx
            .update(schema.memos)
            .set({ content: u.content, tags: u.tags, updatedAt: now })
            .where(eq(schema.memos.id, u.id)),
        ),
      );
    }

    return { updated: updates.length, oldTag, newTag };
  });
}

export async function deleteMemoTag(
  tagRaw: string,
  dbOverride?: DB,
): Promise<{ updated: number; tag: string }> {
  const tag = normalizeTagName(tagRaw);
  if (!tag) {
    throw new Error("标签名称不能为空");
  }

  const db = dbOverride ?? (await getDb());
  const prefix = `${escapeLike(tag)}/%`;

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.memos)
      .where(
        sql`(${tag} = ANY(${schema.memos.tags}) OR EXISTS (SELECT 1 FROM unnest(${schema.memos.tags}) AS tag_item WHERE tag_item LIKE ${prefix}))`,
      );

    const updates: Array<{ id: string; content: string; tags: string[] }> = [];
    for (const row of rows) {
      const nextContent = replaceTagInContent(row.content, tag, null);
      const remainingExplicit = (row.tags ?? []).filter((t) => {
        const norm = normalizeTagName(t);
        return norm !== tag && !norm.startsWith(`${tag}/`);
      });
      const nextTags = mergeMemoTags(nextContent, remainingExplicit);
      const tagsChanged =
        nextTags.length !== (row.tags ?? []).length ||
        nextTags.some((t, idx) => t !== (row.tags ?? [])[idx]);

      if (nextContent !== row.content || tagsChanged) {
        updates.push({ id: row.id, content: nextContent, tags: nextTags });
      }
    }

    const now = new Date();
    for (let i = 0; i < updates.length; i += 50) {
      const chunk = updates.slice(i, i + 50);
      await Promise.all(
        chunk.map((u) =>
          tx
            .update(schema.memos)
            .set({ content: u.content, tags: u.tags, updatedAt: now })
            .where(eq(schema.memos.id, u.id)),
        ),
      );
    }

    return { updated: updates.length, tag };
  });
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
  const memoIdSet = new Set(memoIds);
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
      relationRows.flatMap((r) => [r.memoId, r.relatedMemoId]).filter((id) => !memoIdSet.has(id)),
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
    if (memoIdSet.has(rel.memoId)) {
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
    if (memoIdSet.has(rel.relatedMemoId)) {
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

function resolveLocalTz(): string {
  const candidate =
    process.env.TZ?.trim() ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    "Asia/Shanghai";
  return /^[A-Za-z0-9_/+-]+$/.test(candidate) ? candidate : "Asia/Shanghai";
}

export async function getMemoStats(dbOverride?: DB): Promise<MemoStatsResult> {
  const db = dbOverride ?? (await getDb());
  const localTz = resolveLocalTz();

  const [countRes, tagRowsRes, dayRowsRes] = await Promise.all([
    db.execute<{ total: number; archived: number }>(sql`
      SELECT
        count(*) FILTER (WHERE archived = false)::int AS total,
        count(*) FILTER (WHERE archived = true)::int AS archived
      FROM memos
    `),
    db.execute<{ tag: string; c: number }>(sql`
      SELECT tag, count(*)::int AS c
      FROM memos, unnest(tags) AS tag
      WHERE archived = false
      GROUP BY 1
    `),
    db.execute<{ day: string; c: number }>(sql`
      SELECT
        to_char(created_at AT TIME ZONE ${localTz}, 'YYYY-MM-DD') AS day,
        count(*)::int AS c
      FROM memos
      WHERE archived = false
      GROUP BY 1
    `),
  ]);

  const counts = (countRes.rows[0] as { total: number; archived: number } | undefined) ?? {
    total: 0,
    archived: 0,
  };
  if (!dbOverride) {
    const bucket = getPerfBucket(db, true);
    if (bucket.unarchivedMemosCount === undefined) {
      bucket.unarchivedMemosCount = Number(counts.total ?? 0);
    }
  } else {
    void invalidateMemoCountsCache;
  }

  const dayMap = new Map<string, number>();
  for (const row of dayRowsRes.rows as Array<{ day: string; c: number }>) {
    if (row.day) dayMap.set(row.day, Number(row.c ?? 0));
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

  const tagCounts = (tagRowsRes.rows as Array<{ tag: string; c: number }>)
    .map((r) => ({ tag: r.tag, count: Number(r.c ?? 0) }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-CN"));

  return {
    total: Number(counts.total ?? 0),
    archived: Number(counts.archived ?? 0),
    streakDays,
    tagCounts,
    heatmap,
    dayCounts: Object.fromEntries(dayMap),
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

export async function addDocCategory(
  nameRaw: string,
  dbOverride?: DB,
): Promise<{ categories: string[]; added: string }> {
  const name = normalizeDocCategoryName(nameRaw);
  if (!name) {
    throw new Error("分类名称不能为空");
  }
  const current = await getDocCategories(dbOverride);
  if (current.includes(name)) {
    return { categories: current, added: name };
  }
  if (current.length >= MAX_DOC_CATEGORIES) {
    throw new Error(`最多支持 ${MAX_DOC_CATEGORIES} 个文档分类`);
  }
  const categories = await saveDocCategories([...current, name], dbOverride);
  return { categories, added: name };
}

export async function renameDocCategory(
  oldNameRaw: string,
  newNameRaw: string,
  dbOverride?: DB,
): Promise<{ categories: string[]; updatedDocs: number; oldName: string; newName: string }> {
  const oldName = normalizeDocCategoryName(oldNameRaw);
  const newName = normalizeDocCategoryName(newNameRaw);
  if (!oldName || !newName) {
    throw new Error("分类名称不能为空");
  }
  const current = await getDocCategories(dbOverride);
  if (oldName === newName) {
    return { categories: current, updatedDocs: 0, oldName, newName };
  }

  const db = dbOverride ?? (await getDb());
  const result = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(schema.documents)
      .set({ category: newName, updatedAt: new Date() })
      .where(eq(schema.documents.category, oldName))
      .returning({ id: schema.documents.id });

    const replaced = current.map((item) => (item === oldName ? newName : item));
    if (!current.includes(oldName) && !replaced.includes(newName)) {
      replaced.push(newName);
    }

    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const item of replaced) {
      if (!seen.has(item)) {
        seen.add(item);
        deduped.push(item);
      }
    }

    const categories = await saveDocCategories(deduped, tx as unknown as DB);
    return {
      categories,
      updatedDocs: updatedRows.length,
      oldName,
      newName,
    };
  });
  invalidateSettingsCache(db);
  return result;
}

export async function deleteDocCategory(
  nameRaw: string,
  preferredFallback?: string,
  dbOverride?: DB,
): Promise<{ categories: string[]; movedDocs: number; deleted: string; fallback: string }> {
  const target = normalizeDocCategoryName(nameRaw);
  if (!target) {
    throw new Error("分类名称不能为空");
  }
  const current = await getDocCategories(dbOverride);
  const remaining = current.filter((item) => item !== target);
  if (remaining.length === 0) {
    throw new Error("至少保留一个文档分类");
  }

  const fallback = resolveFallbackDocCategory(remaining, preferredFallback);
  const db = dbOverride ?? (await getDb());
  const result = await db.transaction(async (tx) => {
    const movedRows = await tx
      .update(schema.documents)
      .set({ category: fallback, updatedAt: new Date() })
      .where(eq(schema.documents.category, target))
      .returning({ id: schema.documents.id });

    const categories = await saveDocCategories(remaining, tx as unknown as DB);
    return {
      categories,
      movedDocs: movedRows.length,
      deleted: target,
      fallback,
    };
  });
  invalidateSettingsCache(db);
  return result;
}
