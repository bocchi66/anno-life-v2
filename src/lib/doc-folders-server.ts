import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { DocumentFolder } from "@/db/schema";
import {
  MAX_FOLDER_NAME_LEN,
  ROOT_DOC_CATEGORY,
  buildFolderPathMap,
  getDescendantFolderIds,
  isFolderMoveValid,
  normalizeFolderName,
} from "./doc-folders";
import { invalidateSettingsCache } from "./perf-cache";
import { getDocCategories, getSetting } from "./settings";
import { deleteUploadById } from "./uploads";

const FOLDERS_MIGRATED_KEY = "docs.folders_migrated";
const inFlightInitByDb = new WeakMap<object, Promise<void>>();

export class DocFolderError extends Error {
  status: number;
  code: string;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function truncateCategory(path: string): string {
  return path.slice(0, 60);
}

function dedupeFolderName(
  desiredName: string,
  takenNamesLower: Set<string>,
): string {
  if (!takenNamesLower.has(desiredName.toLowerCase())) {
    return desiredName;
  }
  for (let i = 2; i < 1000; i += 1) {
    const suffix = ` (${i})`;
    const base = desiredName.slice(0, Math.max(1, MAX_FOLDER_NAME_LEN - suffix.length));
    const candidate = `${base}${suffix}`;
    if (!takenNamesLower.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return desiredName;
}

async function isFoldersMigrated(db: DB, hasDbOverride: boolean): Promise<boolean> {
  if (!hasDbOverride) {
    const flag = await getSetting<string>(FOLDERS_MIGRATED_KEY, "");
    return flag === "true";
  }
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, FOLDERS_MIGRATED_KEY))
    .limit(1);
  if (!row || typeof row.value !== "object" || row.value === null) return false;
  return (row.value as { v?: unknown }).v === "true";
}

/**
 * Idempotently migrate legacy flat `docs.categories` & existing `documents.category`
 * into top-level `document_folders` and backfill `documents.folder_id`.
 */
export async function ensureDocumentFoldersInitialized(dbOverride?: DB): Promise<void> {
  const db = dbOverride ?? (await getDb());
  const hasOverride = Boolean(dbOverride);
  if (await isFoldersMigrated(db, hasOverride)) {
    return;
  }

  const existingFlight = inFlightInitByDb.get(db as object);
  if (existingFlight) {
    await existingFlight;
    return;
  }

  const task = (async () => {
    await db.transaction(async (tx) => {
      const txDb = tx as unknown as DB;
      const [already] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, FOLDERS_MIGRATED_KEY))
        .limit(1);
      if (
        already &&
        typeof already.value === "object" &&
        already.value !== null &&
        (already.value as { v?: unknown }).v === "true"
      ) {
        return;
      }

      const [configuredCats, existingFolders, docCategoryRows] = await Promise.all([
        getDocCategories(txDb),
        tx.select().from(schema.documentFolders).orderBy(asc(schema.documentFolders.sortOrder)),
        tx
          .selectDistinct({ category: schema.documents.category })
          .from(schema.documents)
          .where(sql`trim(${schema.documents.category}) <> ''`),
      ]);

      const mergedNames: string[] = [];
      const seenLower = new Set<string>();
      for (const rawName of [
        ...configuredCats,
        ...docCategoryRows.map((r) => r.category),
      ]) {
        const normalized = normalizeFolderName(rawName);
        if (!normalized || normalized === ROOT_DOC_CATEGORY) continue;
        const lower = normalized.toLowerCase();
        if (seenLower.has(lower)) continue;
        seenLower.add(lower);
        mergedNames.push(normalized);
      }

      const topLevelByLower = new Map<string, DocumentFolder>();
      let maxSort = -1;
      for (const folder of existingFolders) {
        if (folder.parentId === null) {
          topLevelByLower.set(folder.name.toLowerCase(), folder);
          if (folder.sortOrder > maxSort) maxSort = folder.sortOrder;
        }
      }

      const toInsert: Array<{ name: string; parentId: null; sortOrder: number }> = [];
      for (const name of mergedNames) {
        if (!topLevelByLower.has(name.toLowerCase())) {
          maxSort += 1;
          toInsert.push({ name, parentId: null, sortOrder: maxSort });
        }
      }

      if (toInsert.length > 0) {
        const inserted = await tx.insert(schema.documentFolders).values(toInsert).returning();
        for (const folder of inserted) {
          topLevelByLower.set(folder.name.toLowerCase(), folder);
        }
      }

      const unlinkedDocs = await tx
        .select({ id: schema.documents.id, category: schema.documents.category })
        .from(schema.documents)
        .where(isNull(schema.documents.folderId));

      const docIdsByFolder = new Map<string, string[]>();
      for (const doc of unlinkedDocs) {
        const normalizedCat = normalizeFolderName(doc.category);
        if (!normalizedCat || normalizedCat === ROOT_DOC_CATEGORY) continue;
        const matchedFolder = topLevelByLower.get(normalizedCat.toLowerCase());
        if (!matchedFolder) continue;
        const bucket = docIdsByFolder.get(matchedFolder.id) ?? [];
        bucket.push(doc.id);
        docIdsByFolder.set(matchedFolder.id, bucket);
      }

      for (const [folderId, docIds] of docIdsByFolder.entries()) {
        for (let i = 0; i < docIds.length; i += 100) {
          await tx
            .update(schema.documents)
            .set({ folderId })
            .where(inArray(schema.documents.id, docIds.slice(i, i + 100)));
        }
      }

      const now = new Date();
      await tx
        .insert(schema.settings)
        .values({ key: FOLDERS_MIGRATED_KEY, value: { v: "true" }, updatedAt: now })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: { v: "true" }, updatedAt: now },
        });
    });

    invalidateSettingsCache(db);
  })();

  inFlightInitByDb.set(db as object, task);
  try {
    await task;
  } finally {
    inFlightInitByDb.delete(db as object);
  }
}

/**
 * List all document folders ordered by sortOrder ascending, then name.
 */
export async function listDocumentFolders(dbOverride?: DB): Promise<DocumentFolder[]> {
  const db = dbOverride ?? (await getDb());
  await ensureDocumentFoldersInitialized(db);
  return db
    .select()
    .from(schema.documentFolders)
    .orderBy(
      asc(schema.documentFolders.sortOrder),
      asc(schema.documentFolders.name),
      asc(schema.documentFolders.createdAt),
    );
}

/**
 * Resolve the human-readable `documents.category` display path for a `folderId`.
 * Throws 404 if a non-null `folderId` does not exist.
 */
export async function resolveDocumentCategoryForFolder(
  folderId: string | null,
  dbOverride?: DB,
): Promise<string> {
  if (!folderId) return ROOT_DOC_CATEGORY;
  const db = dbOverride ?? (await getDb());
  await ensureDocumentFoldersInitialized(db);
  const folders = await db.select().from(schema.documentFolders);
  if (!folders.some((f) => f.id === folderId)) {
    throw new DocFolderError("NOT_FOUND", "目标文件夹不存在", 404);
  }
  const pathMap = buildFolderPathMap(folders);
  return truncateCategory(pathMap.get(folderId) ?? ROOT_DOC_CATEGORY);
}

/**
 * Create a new folder under root (`parentId = null`) or an existing parent folder.
 */
export async function createDocumentFolder(
  input: { name: string; parentId?: string | null },
  dbOverride?: DB,
): Promise<DocumentFolder> {
  const db = dbOverride ?? (await getDb());
  await ensureDocumentFoldersInitialized(db);

  const name = normalizeFolderName(input.name);
  if (!name) {
    throw new DocFolderError("VALIDATION_ERROR", "文件夹名称不能为空", 400);
  }
  const parentId = input.parentId ?? null;

  const existingFolders = await db.select().from(schema.documentFolders);
  if (parentId && !existingFolders.some((f) => f.id === parentId)) {
    throw new DocFolderError("NOT_FOUND", "父文件夹不存在", 404);
  }

  const siblings = existingFolders.filter((f) => f.parentId === parentId);
  if (siblings.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
    throw new DocFolderError("CONFLICT", "同级目录下已存在同名文件夹", 409);
  }

  const nextSortOrder =
    siblings.reduce((max, f) => (f.sortOrder > max ? f.sortOrder : max), -1) + 1;

  const [created] = await db
    .insert(schema.documentFolders)
    .values({
      name,
      parentId,
      sortOrder: nextSortOrder,
    })
    .returning();

  return created!;
}

async function syncSubtreeDocumentCategories(
  tx: Parameters<Parameters<DB["transaction"]>[0]>[0],
  folderIds: string[],
  allFolders: DocumentFolder[],
): Promise<void> {
  if (folderIds.length === 0) return;
  const pathMap = buildFolderPathMap(allFolders);
  const docs = await tx
    .select({ id: schema.documents.id, folderId: schema.documents.folderId })
    .from(schema.documents)
    .where(inArray(schema.documents.folderId, folderIds));

  const docsByCategory = new Map<string, string[]>();
  for (const doc of docs) {
    const cat = doc.folderId
      ? truncateCategory(pathMap.get(doc.folderId) ?? ROOT_DOC_CATEGORY)
      : ROOT_DOC_CATEGORY;
    const list = docsByCategory.get(cat) ?? [];
    list.push(doc.id);
    docsByCategory.set(cat, list);
  }

  for (const [cat, ids] of docsByCategory.entries()) {
    for (let i = 0; i < ids.length; i += 100) {
      await tx
        .update(schema.documents)
        .set({ category: cat })
        .where(inArray(schema.documents.id, ids.slice(i, i + 100)));
    }
  }
}

/**
 * Rename, reorder, or move a folder and keep all subtree documents' `category` synced.
 */
export async function updateDocumentFolder(
  id: string,
  patch: { name?: string; parentId?: string | null; sortOrder?: number },
  dbOverride?: DB,
): Promise<DocumentFolder> {
  const db = dbOverride ?? (await getDb());
  await ensureDocumentFoldersInitialized(db);

  return db.transaction(async (tx) => {
    const allFolders = await tx.select().from(schema.documentFolders);
    const target = allFolders.find((f) => f.id === id);
    if (!target) {
      throw new DocFolderError("NOT_FOUND", "文件夹不存在", 404);
    }

    const nextName =
      patch.name !== undefined ? normalizeFolderName(patch.name) : target.name;
    if (!nextName) {
      throw new DocFolderError("VALIDATION_ERROR", "文件夹名称不能为空", 400);
    }

    const nextParentId =
      patch.parentId !== undefined ? patch.parentId : target.parentId;
    if (nextParentId !== null && !allFolders.some((f) => f.id === nextParentId)) {
      throw new DocFolderError("NOT_FOUND", "目标父文件夹不存在", 404);
    }

    if (!isFolderMoveValid(id, nextParentId, allFolders)) {
      throw new DocFolderError(
        "VALIDATION_ERROR",
        "不能将文件夹移动到自身或子文件夹中",
        400,
      );
    }

    const siblingConflict = allFolders.some(
      (f) =>
        f.id !== id &&
        f.parentId === nextParentId &&
        f.name.toLowerCase() === nextName.toLowerCase(),
    );
    if (siblingConflict) {
      throw new DocFolderError("CONFLICT", "目标目录下已存在同名文件夹", 409);
    }

    const nextSortOrder =
      patch.sortOrder !== undefined
        ? patch.sortOrder
        : nextParentId !== target.parentId
          ? allFolders
              .filter((f) => f.parentId === nextParentId && f.id !== id)
              .reduce((max, f) => (f.sortOrder > max ? f.sortOrder : max), -1) + 1
          : target.sortOrder;

    const [updated] = await tx
      .update(schema.documentFolders)
      .set({
        name: nextName,
        parentId: nextParentId,
        sortOrder: nextSortOrder,
        updatedAt: new Date(),
      })
      .where(eq(schema.documentFolders.id, id))
      .returning();

    if (!updated) {
      throw new DocFolderError("NOT_FOUND", "文件夹不存在", 404);
    }

    if (nextName !== target.name || nextParentId !== target.parentId) {
      const nextAll = allFolders.map((f) => (f.id === id ? updated : f));
      const subtreeIds = [...getDescendantFolderIds(id, nextAll)];
      await syncSubtreeDocumentCategories(tx, subtreeIds, nextAll);
    }

    return updated;
  });
}

export interface DeleteFolderResult {
  deleted: true;
  mode: "move_up" | "cascade";
  movedDocs: number;
  movedFolders: number;
  deletedDocs: number;
  deletedFolders: number;
}

/**
 * Delete a folder either safely (`move_up`: move direct children/docs to parent folder)
 * or recursively (`cascade`: delete subtree folders, docs, and their uploaded attachments).
 */
export async function deleteDocumentFolder(
  id: string,
  mode: "move_up" | "cascade" = "move_up",
  dbOverride?: DB,
): Promise<DeleteFolderResult> {
  const db = dbOverride ?? (await getDb());
  await ensureDocumentFoldersInitialized(db);

  if (mode === "cascade") {
    const attachmentIdsToDelete: string[] = [];
    let deletedDocs = 0;
    let deletedFolders = 0;

    await db.transaction(async (tx) => {
      const allFolders = await tx.select().from(schema.documentFolders);
      const target = allFolders.find((f) => f.id === id);
      if (!target) {
        throw new DocFolderError("NOT_FOUND", "文件夹不存在", 404);
      }

      const subtreeIds = [...getDescendantFolderIds(id, allFolders)];
      deletedFolders = subtreeIds.length;

      const docRows = await tx
        .select({ id: schema.documents.id })
        .from(schema.documents)
        .where(inArray(schema.documents.folderId, subtreeIds));
      const docIds = docRows.map((d) => d.id);
      deletedDocs = docIds.length;

      if (docIds.length > 0) {
        const linkedAtts = await tx
          .select({ id: schema.attachments.id })
          .from(schema.attachments)
          .where(
            and(
              eq(schema.attachments.entityType, "document"),
              inArray(schema.attachments.entityId, docIds),
            ),
          );
        attachmentIdsToDelete.push(...linkedAtts.map((a) => a.id));
        await tx.delete(schema.documents).where(inArray(schema.documents.id, docIds));
      }

      await tx
        .delete(schema.documentFolders)
        .where(inArray(schema.documentFolders.id, subtreeIds));
    });

    for (const attId of attachmentIdsToDelete) {
      await deleteUploadById(attId, db);
    }

    return {
      deleted: true,
      mode,
      movedDocs: 0,
      movedFolders: 0,
      deletedDocs,
      deletedFolders,
    };
  }

  return db.transaction(async (tx) => {
    const allFolders = await tx.select().from(schema.documentFolders);
    const target = allFolders.find((f) => f.id === id);
    if (!target) {
      throw new DocFolderError("NOT_FOUND", "文件夹不存在", 404);
    }

    const nextParentId = target.parentId;
    const directChildren = allFolders.filter((f) => f.parentId === id);

    // Track names already occupying `nextParentId` (excluding `target` which is being deleted).
    const takenNamesLower = new Set(
      allFolders
        .filter((f) => f.parentId === nextParentId && f.id !== id)
        .map((f) => f.name.toLowerCase()),
    );

    const movedFolderUpdates: Array<{ id: string; name: string }> = [];
    for (const child of directChildren) {
      const safeName = dedupeFolderName(child.name, takenNamesLower);
      takenNamesLower.add(safeName.toLowerCase());
      movedFolderUpdates.push({ id: child.id, name: safeName });
    }

    const now = new Date();
    for (const item of movedFolderUpdates) {
      await tx
        .update(schema.documentFolders)
        .set({ parentId: nextParentId, name: item.name, updatedAt: now })
        .where(eq(schema.documentFolders.id, item.id));
    }

    const nextParentPath = nextParentId
      ? truncateCategory(buildFolderPathMap(allFolders).get(nextParentId) ?? ROOT_DOC_CATEGORY)
      : ROOT_DOC_CATEGORY;

    const movedDocRows = await tx
      .update(schema.documents)
      .set({ folderId: nextParentId, category: nextParentPath })
      .where(eq(schema.documents.folderId, id))
      .returning({ id: schema.documents.id });

    await tx.delete(schema.documentFolders).where(eq(schema.documentFolders.id, id));

    if (movedFolderUpdates.length > 0) {
      const remainingFolders = allFolders
        .filter((f) => f.id !== id)
        .map((f) => {
          const moved = movedFolderUpdates.find((m) => m.id === f.id);
          return moved ? { ...f, parentId: nextParentId, name: moved.name } : f;
        });

      const affectedFolderIds = new Set<string>();
      for (const item of movedFolderUpdates) {
        for (const descId of getDescendantFolderIds(item.id, remainingFolders)) {
          affectedFolderIds.add(descId);
        }
      }
      await syncSubtreeDocumentCategories(tx, [...affectedFolderIds], remainingFolders);
    }

    return {
      deleted: true,
      mode: "move_up",
      movedDocs: movedDocRows.length,
      movedFolders: movedFolderUpdates.length,
      deletedDocs: 0,
      deletedFolders: 1,
    };
  });
}
