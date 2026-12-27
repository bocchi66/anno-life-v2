import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  deleteMemoTag,
  extractTagsFromContent,
  getMemoStats,
  listDocuments,
  listMemosWithRelations,
  mergeMemoTags,
  renameMemoTag,
} from "./memos";
import {
  cleanupUnreferencedUploads,
  detectImageMime,
  resolveSafeUploadPath,
  saveUploadedBuffer,
} from "./uploads";

describe("extractTagsFromContent & mergeMemoTags", () => {
  it("extracts hierarchical unicode tags while ignoring URLs and code blocks", () => {
    const text = [
      "今天完成了 #工作/架构 评审，准备 #阅读",
      "链接 https://example.com/#fragment 不算标签",
      "`#inlineCode` 也不算",
      "```\n#fencedCode\n```",
    ].join("\n");

    expect(extractTagsFromContent(text)).toEqual(["工作/架构", "阅读"]);
    expect(mergeMemoTags(text, ["#阅读", "复盘"])).toEqual(["工作/架构", "阅读", "复盘"]);
  });
});

describe("uploads security helpers", () => {
  it("validates image magic bytes and rejects SVG/HTML", () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectImageMime(pngHeader)).toEqual({ mimeType: "image/png", ext: "png" });

    const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectImageMime(jpgHeader)).toEqual({ mimeType: "image/jpeg", ext: "jpg" });

    const svgPayload = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>");
    expect(detectImageMime(svgPayload)).toBeNull();
  });

  it("blocks path traversal in resolveSafeUploadPath", () => {
    expect(() => resolveSafeUploadPath("../secret.png")).toThrow();
    expect(() => resolveSafeUploadPath("/etc/passwd")).toThrow();
    expect(() => resolveSafeUploadPath("2026/12/bad\0.png")).toThrow();
    expect(resolveSafeUploadPath("2026/12/good.png")).toContain(path.join("2026", "12", "good.png"));
  });
});

describe("memos & documents database integration", () => {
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

  it("supports prefix tag filtering, bidirectional relations, stats, and documents", async () => {
    const [m1] = await db
      .insert(schema.memos)
      .values({
        content: "第一条闪念 #工作/想法",
        tags: ["工作/想法"],
        pinned: true,
      })
      .returning();

    const [m2] = await db
      .insert(schema.memos)
      .values({
        content: "第二条日常 #生活",
        tags: ["生活"],
      })
      .returning();

    await db.insert(schema.memoRelations).values({
      memoId: m1.id,
      relatedMemoId: m2.id,
      relationType: "reference",
    });

    const filtered = await listMemosWithRelations({ tag: "工作" }, db);
    expect(filtered.total).toBe(1);
    expect(filtered.rows[0]?.id).toBe(m1.id);
    expect(filtered.rows[0]?.relations).toHaveLength(1);
    expect(filtered.rows[0]?.relations[0]?.relatedMemoId).toBe(m2.id);

    const stats = await getMemoStats(db);
    expect(stats.total).toBe(2);
    expect(stats.streakDays).toBeGreaterThanOrEqual(1);
    expect(stats.heatmap).toHaveLength(84);

    await db.insert(schema.documents).values({
      title: "第一性原理",
      category: "底层逻辑",
      content: "# 内容",
    });
    const docs = await listDocuments({ category: "底层逻辑" }, db);
    expect(docs).toHaveLength(1);
    expect(docs[0]?.title).toBe("第一性原理");
  });

  it("cleans up unreferenced memo attachments on disk & DB while preserving shared ones", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "anon-memos-clean-"));
    const prevDir = process.env.UPLOADS_DIR;
    process.env.UPLOADS_DIR = tmpDir;
    try {
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 12]);
      const orphanAtt = await saveUploadedBuffer({
        buffer: pngBytes,
        filename: "orphan.png",
        entityType: "memo",
        db,
      });
      const sharedAtt = await saveUploadedBuffer({
        buffer: pngBytes,
        filename: "shared.png",
        entityType: "memo",
        db,
      });

      const [memoA] = await db
        .insert(schema.memos)
        .values({ content: "A", attachmentIds: [orphanAtt.id, sharedAtt.id] })
        .returning();
      await db
        .insert(schema.memos)
        .values({ content: "B", attachmentIds: [sharedAtt.id] });

      await db.delete(schema.memos).where(eq(schema.memos.id, memoA.id));
      const removed = await cleanupUnreferencedUploads([orphanAtt.id, sharedAtt.id], db);
      expect(removed).toBe(1);

      const [orphanDb] = await db
        .select()
        .from(schema.attachments)
        .where(eq(schema.attachments.id, orphanAtt.id));
      const [sharedDb] = await db
        .select()
        .from(schema.attachments)
        .where(eq(schema.attachments.id, sharedAtt.id));
      expect(orphanDb).toBeUndefined();
      expect(sharedDb?.id).toBe(sharedAtt.id);

      const orphanExists = await fs
        .access(resolveSafeUploadPath(orphanAtt.storagePath))
        .then(() => true)
        .catch(() => false);
      const sharedExists = await fs
        .access(resolveSafeUploadPath(sharedAtt.storagePath))
        .then(() => true)
        .catch(() => false);
      expect(orphanExists).toBe(false);
      expect(sharedExists).toBe(true);
    } finally {
      if (prevDir === undefined) delete process.env.UPLOADS_DIR;
      else process.env.UPLOADS_DIR = prevDir;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("renames and deletes tags across memos including hierarchical children", async () => {
    const [a] = await db
      .insert(schema.memos)
      .values({
        content: "整理 #项目/核心 与 #项目",
        tags: ["项目/核心", "项目", "外部标签"],
      })
      .returning();

    const [b] = await db
      .insert(schema.memos)
      .values({
        content: "记录 #项目管理 保留不变",
        tags: ["项目管理"],
      })
      .returning();

    const renamed = await renameMemoTag("项目", "工程", db);
    expect(renamed.updated).toBe(1);

    const [aAfterRename] = await db.select().from(schema.memos).where(eq(schema.memos.id, a.id));
    const [bAfterRename] = await db.select().from(schema.memos).where(eq(schema.memos.id, b.id));
    expect(aAfterRename?.content).toBe("整理 #工程/核心 与 #工程");
    expect(aAfterRename?.tags).toEqual(["工程/核心", "工程", "外部标签"]);
    expect(bAfterRename?.content).toBe("记录 #项目管理 保留不变");

    const deleted = await deleteMemoTag("工程", db);
    expect(deleted.updated).toBe(1);

    const [aAfterDelete] = await db.select().from(schema.memos).where(eq(schema.memos.id, a.id));
    expect(aAfterDelete?.content).toBe("整理 与");
    expect(aAfterDelete?.tags).toEqual(["外部标签"]);
  });
});
