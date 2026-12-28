import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  DEFAULT_DOC_CATEGORIES,
  FALLBACK_DOC_CATEGORY,
  normalizeDocCategoryList,
  parseDocCategories,
  resolveFallbackDocCategory,
} from "./doc-categories";
import { addDocCategory, deleteDocCategory, listDocuments, renameDocCategory } from "./memos";
import { getDocCategories } from "./settings";

describe("doc-categories pure helpers", () => {
  it("normalizes lists, parses JSON, and preserves defaults", () => {
    expect(parseDocCategories("")).toEqual([...DEFAULT_DOC_CATEGORIES]);
    expect(parseDocCategories("invalid json")).toEqual([...DEFAULT_DOC_CATEGORIES]);
    expect(normalizeDocCategoryList([" 架构设计 ", "架构设计", "", "读书笔记"])).toEqual([
      "架构设计",
      "读书笔记",
    ]);
    expect(resolveFallbackDocCategory(["底层逻辑", "知识笔记"])).toBe(FALLBACK_DOC_CATEGORY);
    expect(resolveFallbackDocCategory(["自定义A", "自定义B"])).toBe("自定义A");
  });
});

describe("document category DB management", () => {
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

  it("adds, renames (syncing documents), and deletes categories with fallback protection", async () => {
    const added = await addDocCategory("投资复盘", db);
    expect(added.added).toBe("投资复盘");
    expect(added.categories).toContain("投资复盘");
    expect(await getDocCategories(db)).toContain("投资复盘");

    const [doc] = await db
      .insert(schema.documents)
      .values({
        title: "2026 Q4 总结",
        category: "投资复盘",
        content: "# 总结",
      })
      .returning();

    const renamed = await renameDocCategory("投资复盘", "资产配置", db);
    expect(renamed.updatedDocs).toBe(1);
    expect(renamed.categories).toContain("资产配置");
    expect(renamed.categories).not.toContain("投资复盘");

    const [afterRename] = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, doc.id));
    expect(afterRename?.category).toBe("资产配置");

    const deleted = await deleteDocCategory("资产配置", undefined, db);
    expect(deleted.movedDocs).toBe(1);
    expect(deleted.fallback).toBe(FALLBACK_DOC_CATEGORY);
    expect(deleted.categories).not.toContain("资产配置");

    const docsInFallback = await listDocuments({ category: FALLBACK_DOC_CATEGORY }, db);
    expect(docsInFallback.some((d) => d.id === doc.id)).toBe(true);

    // Deleting down to the last category works, and deleting the final one throws.
    let remaining = await getDocCategories(db);
    while (remaining.length > 1) {
      const res = await deleteDocCategory(remaining[remaining.length - 1]!, undefined, db);
      remaining = res.categories;
    }
    await expect(deleteDocCategory(remaining[0]!, undefined, db)).rejects.toThrow("至少保留一个文档分类");
  });
});
