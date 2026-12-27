import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";

describe("M1 workbench schema & migration", () => {
  let client: PGlite;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates all 7 M1 tables via migrations", async () => {
    const res = await client.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'tasks',
          'task_subtasks',
          'memos',
          'memo_relations',
          'documents',
          'attachments',
          'api_tokens'
        )
      ORDER BY table_name
    `);
    expect(res.rows.map((r) => r.table_name)).toEqual([
      "api_tokens",
      "attachments",
      "documents",
      "memo_relations",
      "memos",
      "task_subtasks",
      "tasks",
    ]);
  });

  it("supports tasks, subtasks, linked_item SET NULL, and cascade deletes", async () => {
    const [item] = await db
      .insert(schema.items)
      .values({ type: "book", title: "测试书籍" })
      .returning();

    const [task] = await db
      .insert(schema.tasks)
      .values({
        title: "读完第一章",
        priority: "p1",
        status: "in_progress",
        dueDate: "2026-12-26",
        recurrenceRule: { freq: "weekly", interval: 1, byWeekday: [6] },
        linkedItemId: item.id,
      })
      .returning();

    const [subtask] = await db
      .insert(schema.taskSubtasks)
      .values({ taskId: task.id, title: "整理笔记", sortOrder: 1 })
      .returning();
    expect(subtask.completed).toBe(false);

    await db.delete(schema.items).where(eq(schema.items.id, item.id));
    const [afterItemDelete] = await db
      .select()
      .from(schema.tasks)
      .where(eq(schema.tasks.id, task.id));
    expect(afterItemDelete?.linkedItemId).toBeNull();

    await db.delete(schema.tasks).where(eq(schema.tasks.id, task.id));
    const subtasksLeft = await db
      .select()
      .from(schema.taskSubtasks)
      .where(eq(schema.taskSubtasks.taskId, task.id));
    expect(subtasksLeft).toHaveLength(0);
  });

  it("supports memos, memo_relations cascade, documents, attachments, and api_tokens", async () => {
    const [attachment] = await db
      .insert(schema.attachments)
      .values({
        filename: "note.png",
        mimeType: "image/png",
        sizeBytes: 1024,
        storagePath: "2026/12/test-note.png",
        entityType: "memo",
      })
      .returning();

    const [memoA] = await db
      .insert(schema.memos)
      .values({
        content: "第一条闪念 #工作/想法",
        tags: ["工作/想法"],
        pinned: true,
        attachmentIds: [attachment.id],
      })
      .returning();

    const [memoB] = await db
      .insert(schema.memos)
      .values({ content: "关联闪念", source: "api" })
      .returning();

    await db.insert(schema.memoRelations).values({
      memoId: memoA.id,
      relatedMemoId: memoB.id,
      relationType: "reference",
    });

    await db.delete(schema.memos).where(eq(schema.memos.id, memoB.id));
    const relationsLeft = await db
      .select()
      .from(schema.memoRelations)
      .where(eq(schema.memoRelations.memoId, memoA.id));
    expect(relationsLeft).toHaveLength(0);

    const [doc] = await db
      .insert(schema.documents)
      .values({
        title: "底层逻辑备忘",
        category: "底层逻辑",
        content: "# 原则",
        tags: ["原则"],
      })
      .returning();
    expect(doc.category).toBe("底层逻辑");

    const [token] = await db
      .insert(schema.apiTokens)
      .values({
        name: "iPhone 快捷指令",
        tokenPrefix: "anon_pat_12345678",
        tokenHash: "sha256_hash_demo_1",
      })
      .returning();
    expect(token.scopes).toEqual(["read", "memos:write", "tasks:write"]);
  });

  it("executes 0005_workbench_m1.sql and 0006_task_start_date.sql idempotently on an already migrated DB", async () => {
    for (const fileName of ["0005_workbench_m1.sql", "0006_task_start_date.sql"]) {
      const sqlText = fs.readFileSync(
        path.join(process.cwd(), "drizzle", fileName),
        "utf8",
      );
      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);

      for (const stmt of statements) {
        await expect(client.exec(stmt)).resolves.toBeDefined();
      }
    }
  });
});
