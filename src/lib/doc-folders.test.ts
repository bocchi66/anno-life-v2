import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { DEFAULT_DOC_CATEGORIES } from "./doc-categories";
import {
  ROOT_DOC_CATEGORY,
  buildFolderPathMap,
  buildFolderSelectOptions,
  computeFolderDeleteImpact,
  countDocsInSubtree,
  getDescendantFolderIds,
  getFolderAncestorIds,
  isFolderMoveValid,
  normalizeFolderName,
} from "./doc-folders";
import {
  createDocumentFolder,
  deleteDocumentFolder,
  listDocumentFolders,
  resolveDocumentCategoryForFolder,
  updateDocumentFolder,
} from "./doc-folders-server";

describe("doc-folders pure helpers", () => {
  const tree = [
    { id: "f-root-1", name: "技术", parentId: null, sortOrder: 1 },
    { id: "f-root-2", name: "生活", parentId: null, sortOrder: 0 },
    { id: "f-sub-1", name: "前端", parentId: "f-root-1", sortOrder: 0 },
    { id: "f-sub-2", name: "React", parentId: "f-sub-1", sortOrder: 0 },
  ];

  it("normalizes folder names by stripping path slashes and extra spaces", () => {
    expect(normalizeFolderName("  架构 / 设计\\笔记  ")).toBe("架构 设计 笔记");
    expect(normalizeFolderName("///")).toBe("");
    expect(normalizeFolderName("a".repeat(60)).length).toBe(48);
  });

  it("builds folder paths, ancestors, descendants, and prevents cyclic moves", () => {
    const pathMap = buildFolderPathMap(tree);
    expect(pathMap.get("f-sub-2")).toBe("技术 / 前端 / React");

    const cyclic = [
      { id: "a", name: "A", parentId: "b" },
      { id: "b", name: "B", parentId: "a" },
    ];
    expect(buildFolderPathMap(cyclic).get("a")).toBe("B / A");

    expect(getFolderAncestorIds("f-sub-2", tree)).toEqual(["f-root-1", "f-sub-1"]);
    expect(getDescendantFolderIds("f-root-1", tree)).toEqual(
      new Set(["f-root-1", "f-sub-1", "f-sub-2"]),
    );
    expect(isFolderMoveValid("f-root-1", "f-sub-2", tree)).toBe(false);
    expect(isFolderMoveValid("f-root-1", "f-root-1", tree)).toBe(false);
    expect(isFolderMoveValid("f-sub-1", "f-root-2", tree)).toBe(true);
    expect(isFolderMoveValid("f-sub-1", null, tree)).toBe(true);
  });

  it("builds select options and counts subtree documents excluding archived ones", () => {
    const options = buildFolderSelectOptions(tree);
    expect(options[0]).toEqual({ value: "", label: `根目录（${ROOT_DOC_CATEGORY}）`, depth: 0 });
    expect(options.map((o) => o.label)).toContain("技术 / 前端 / React");

    const docs = [
      { folderId: "f-sub-2", archived: false },
      { folderId: "f-sub-1", archived: false },
      { folderId: "f-sub-1", archived: true },
      { folderId: null, archived: false },
    ];
    const counts = countDocsInSubtree(tree, docs);
    expect(counts.get("f-sub-2")).toBe(1);
    expect(counts.get("f-sub-1")).toBe(2);
    expect(counts.get("f-root-1")).toBe(2);
    expect(counts.get("f-root-2")).toBe(0);

    expect(computeFolderDeleteImpact("f-root-1", tree, docs)).toEqual({
      subfolderCount: 2,
      docCount: 2,
    });
  });
});

describe("document folder DB lifecycle & migration", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  it("migrates legacy categories idempotently, supports nested CRUD, safe move_up & cascade delete", async () => {
    const [legacyDoc] = await db
      .insert(schema.documents)
      .values({
        title: "旧分类文档",
        category: "自建分类",
        content: "# legacy",
      })
      .returning();

    const migratedFolders = await listDocumentFolders(db);
    for (const def of DEFAULT_DOC_CATEGORIES) {
      expect(migratedFolders.some((f) => f.name === def && f.parentId === null)).toBe(true);
    }
    const customFolder = migratedFolders.find((f) => f.name === "自建分类");
    expect(customFolder).toBeDefined();

    const [backfilledDoc] = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, legacyDoc!.id));
    expect(backfilledDoc?.folderId).toBe(customFolder!.id);

    // Nested folder creation & category sync on rename / move
    const parent = await createDocumentFolder({ name: "研发体系" }, db);
    const child = await createDocumentFolder({ name: "前端架构", parentId: parent.id }, db);
    const grandchild = await createDocumentFolder({ name: "性能专项", parentId: child.id }, db);

    const catPath = await resolveDocumentCategoryForFolder(grandchild.id, db);
    expect(catPath).toBe("研发体系 / 前端架构 / 性能专项");

    const [nestedDoc] = await db
      .insert(schema.documents)
      .values({
        title: "SSR 缓存笔记",
        folderId: grandchild.id,
        category: catPath,
        content: "content",
      })
      .returning();

    // Prevent cyclic move
    await expect(
      updateDocumentFolder(parent.id, { parentId: grandchild.id }, db),
    ).rejects.toThrow("不能将文件夹移动到自身或子文件夹中");

    // Rename parent -> syncs descendant document `category`
    await updateDocumentFolder(parent.id, { name: "工程体系" }, db);
    const [afterRename] = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, nestedDoc!.id));
    expect(afterRename?.category).toBe("工程体系 / 前端架构 / 性能专项");

    // Safe delete (move_up) with sibling duplicate name protection:
    // Create a top-level folder also named "前端架构", then delete "工程体系" -> child becomes "前端架构 (2)"
    await createDocumentFolder({ name: "前端架构" }, db);
    const moveUpResult = await deleteDocumentFolder(parent.id, "move_up", db);
    expect(moveUpResult.mode).toBe("move_up");
    expect(moveUpResult.deletedFolders).toBe(1);
    expect(moveUpResult.movedFolders).toBe(1);

    const [movedChild] = await db
      .select()
      .from(schema.documentFolders)
      .where(eq(schema.documentFolders.id, child.id));
    expect(movedChild?.parentId).toBeNull();
    expect(movedChild?.name).toBe("前端架构 (2)");

    const [docAfterMoveUp] = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, nestedDoc!.id));
    expect(docAfterMoveUp?.category).toBe("前端架构 (2) / 性能专项");

    // Cascade delete removes subfolder tree, documents, and linked attachments
    const [att] = await db
      .insert(schema.attachments)
      .values({
        filename: "pic.png",
        mimeType: "image/png",
        sizeBytes: 123,
        storagePath: "2026-12/non-existent-test-file.png",
        entityType: "document",
        entityId: nestedDoc!.id,
      })
      .returning();

    const cascadeResult = await deleteDocumentFolder(child.id, "cascade", db);
    expect(cascadeResult.mode).toBe("cascade");
    expect(cascadeResult.deletedFolders).toBe(2);
    expect(cascadeResult.deletedDocs).toBe(1);

    const remainingNestedDocs = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, nestedDoc!.id));
    expect(remainingNestedDocs).toHaveLength(0);

    const remainingAtts = await db
      .select()
      .from(schema.attachments)
      .where(eq(schema.attachments.id, att!.id));
    expect(remainingAtts).toHaveLength(0);

    // Deleting all folders must NOT regenerate default folders (migration stays idempotent)
    let all = await listDocumentFolders(db);
    for (const folder of all) {
      await deleteDocumentFolder(folder.id, "move_up", db);
    }
    all = await listDocumentFolders(db);
    expect(all).toHaveLength(0);
  });
});
