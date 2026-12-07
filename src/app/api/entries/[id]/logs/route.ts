import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { logCreateSchema } from "@/lib/validation";
import { statusLabel } from "@/lib/media";
import { todayISO } from "@/lib/utils";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.logs)
      .where(eq(schema.logs.entryId, id))
      .orderBy(schema.logs.occurredAt);
    return ok(rows);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db
      .select({ entry: schema.entries, item: schema.items })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(eq(schema.entries.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return fail("NOT_FOUND", "条目不存在", 404);
    if (row.item.type === "game") {
      return fail("VALIDATION_ERROR", "游戏板块不产生日志，请直接维护累计时长", 422);
    }

    const parsed = logCreateSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("；"), 422);
    }
    const data = parsed.data;
    const { entry } = row;

    // Bulk episode check-in: marks every missing episode up to the clicked one.
    if (data.episodes?.length) {
      const existing = await db
        .select({ kind: schema.logs.kind, meta: schema.logs.meta, progressTo: schema.logs.progressTo })
        .from(schema.logs)
        .where(eq(schema.logs.entryId, id));

      const watched = new Set<string>();
      for (const log of existing) {
        if (log.kind !== "episode_watch") continue;
        const logMeta = (log.meta ?? {}) as { season?: number; episode?: number };
        const seasonNo = logMeta.season ?? 1;
        const episodeNo = logMeta.episode ?? log.progressTo;
        if (episodeNo !== null && episodeNo !== undefined) {
          watched.add(`${seasonNo}-${episodeNo}`);
        }
      }

      const missing = data.episodes.filter((ep) => !watched.has(`${ep.season}-${ep.episode}`));
      const base = watched.size;
      const inserted = missing.length
        ? await db
            .insert(schema.logs)
            .values(
              missing.map((ep, index) => ({
                entryId: id,
                kind: "episode_watch" as const,
                occurredAt: new Date(),
                durationMin: null,
                progressFrom: base + index,
                progressTo: base + index + 1,
                meta: { season: ep.season, episode: ep.episode, cascade: true },
              })),
            )
            .returning()
        : [];

      const totalWatched = base + missing.length;
      const updates: Partial<typeof schema.entries.$inferInsert> = {
        updatedAt: new Date(),
        progress: totalWatched,
      };
      if (entry.status === "planned" || entry.status === "wishlist") {
        updates.status = "in_progress";
        updates.startedAt = entry.startedAt ?? todayISO();
      }
      if (entry.progressTotal && totalWatched >= entry.progressTotal) {
        updates.status = "completed";
        updates.finishedAt = entry.finishedAt ?? todayISO();
      }

      await db.update(schema.entries).set(updates).where(eq(schema.entries.id, id));

      if (updates.status === "completed" && entry.status !== "completed") {
        await db.insert(schema.logs).values({
          entryId: id,
          kind: "status_change",
          occurredAt: new Date(),
          content: `状态：${statusLabel(row.item.type, entry.status)} → ${statusLabel(row.item.type, "completed")}`,
          meta: { from: entry.status, to: "completed", auto: true },
        });
      }

      const updated = await db
        .select()
        .from(schema.entries)
        .where(eq(schema.entries.id, id))
        .limit(1);

      return ok({ logs: inserted, entry: updated[0] ?? { ...entry, ...updates } }, null, 201);
    }

    let progressFrom = data.progressFrom ?? entry.progress ?? null;
    let progressTo = data.progressTo ?? null;

    if (data.kind === "episode_watch" && progressTo === null) {
      progressTo = (entry.progress ?? 0) + 1;
      progressFrom = entry.progress ?? 0;
    }
    if (data.kind === "read_session" && progressTo === null && progressFrom !== null) {
      progressTo = progressFrom + (data.meta?.pages as number | undefined ?? 0);
    }

    const meta: Record<string, unknown> = { ...(data.meta ?? {}) };
    if (data.season) meta.season = data.season;
    if (data.episode) meta.episode = data.episode;

    const inserted = await db
      .insert(schema.logs)
      .values({
        entryId: id,
        kind: data.kind,
        occurredAt: data.occurredAt ? new Date(data.occurredAt) : new Date(),
        durationMin: data.durationMin ?? null,
        progressFrom,
        progressTo,
        content: data.content || null,
        meta: Object.keys(meta).length ? meta : null,
      })
      .returning();

    const updates: Partial<typeof schema.entries.$inferInsert> = { updatedAt: new Date() };
    if (progressTo !== null && progressTo !== undefined) {
      updates.progress = Math.max(entry.progress ?? 0, Math.round(progressTo));
    }
    if (data.durationMin) {
      updates.totalTimeMin = (entry.totalTimeMin ?? 0) + Math.round(data.durationMin);
    }
    if (entry.status === "planned" || entry.status === "wishlist") {
      updates.status = "in_progress";
      updates.startedAt = entry.startedAt ?? todayISO();
    }
    if (entry.progressTotal && progressTo !== null && progressTo >= entry.progressTotal) {
      updates.status = "completed";
      updates.finishedAt = entry.finishedAt ?? todayISO();
    }

    await db.update(schema.entries).set(updates).where(eq(schema.entries.id, id));

    if (updates.status === "completed" && entry.status !== "completed") {
      await db.insert(schema.logs).values({
        entryId: id,
        kind: "status_change",
        occurredAt: new Date(),
        content: `状态：${statusLabel(row.item.type, entry.status)} → ${statusLabel(row.item.type, "completed")}`,
        meta: { from: entry.status, to: "completed", auto: true },
      });
    }

    return ok({ log: inserted[0], entry: { ...entry, ...updates } }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
