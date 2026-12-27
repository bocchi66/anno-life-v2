import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateArchiveCaches } from "@/lib/perf-cache";
import { findItemByExternal, createItemFromMetadata } from "@/lib/items";
import { listLibrary, type SortKey } from "@/lib/library";
import { entryCreateSchema, entryStatusSchema, mediaTypeSchema } from "@/lib/validation";
import { getProvider } from "@/providers";
import { SECTIONS, type SectionKey } from "@/lib/media";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sectionParam = url.searchParams.get("section") as SectionKey | null;
    const section = sectionParam && sectionParam in SECTIONS ? sectionParam : undefined;
    const typeParam = url.searchParams.get("type");
    const type = mediaTypeSchema.safeParse(typeParam).success ? mediaTypeSchema.parse(typeParam) : undefined;
    const statuses = url.searchParams
      .getAll("status")
      .flatMap((s) => s.split(","))
      .map((s) => entryStatusSchema.safeParse(s))
      .filter((r) => r.success)
      .map((r) => r.data);
    const year = Number(url.searchParams.get("year")) || undefined;
    const country = url.searchParams.get("country") || undefined;
    const genre = url.searchParams.get("genre") || undefined;
    const ratingParam = url.searchParams.get("rating");
    const parsedRating =
      ratingParam !== null && ratingParam !== "" && ratingParam !== "unrated"
        ? Number(ratingParam)
        : undefined;
    const rating = parsedRating !== undefined && Number.isFinite(parsedRating) ? parsedRating : undefined;
    const unrated = ratingParam === "unrated";
    const q = url.searchParams.get("q") || undefined;
    const favorite = url.searchParams.get("favorite") === "1";
    const sort = (url.searchParams.get("sort") as SortKey | null) ?? "updated";
    const page = Number(url.searchParams.get("page")) || 1;
    const pageSize = Number(url.searchParams.get("pageSize")) || 48;

    const result = await listLibrary({
      section,
      type,
      statuses: statuses.length ? statuses : undefined,
      year,
      country,
      genre,
      rating,
      unrated,
      query: q,
      favorite,
      sort,
      page,
      pageSize,
    });

    return ok(result.entries, { page: result.page, total: result.total, pageSize: result.pageSize });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<Record<string, unknown>>(request);
    const parsed = entryCreateSchema.safeParse(body);
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("；"), 422);
    }
    const data = parsed.data;
    const db = await getDb();

    let itemId = data.itemId ?? null;

    if (!itemId) {
      if (!data.provider || !data.externalId) {
        return fail("VALIDATION_ERROR", "需要提供 itemId，或 provider + externalId", 422);
      }
      const existing = await findItemByExternal(data.provider, data.externalId);
      if (existing) {
        itemId = existing;
      } else {
        const provider = getProvider(data.provider);
        if (!provider) return fail("PROVIDER_UNKNOWN", `未知的数据源：${data.provider}`, 400);
        const detail = await provider.getDetail(
          data.externalId,
          data.type ?? provider.supports[0],
          data.sourceType,
        );
        const created = await createItemFromMetadata(detail, {
          status: data.status,
          withEntry: true,
          entry: {
            rating: data.rating !== undefined && data.rating !== null ? String(data.rating) : null,
            source: data.source ?? "manual",
          },
        });
        itemId = created.item.id;
        if (created.entry) {
          await db
            .update(schema.entries)
            .set({
              progressTotal: data.progressTotal != null ? Number(data.progressTotal) : created.entry.progressTotal,
            })
            .where(eq(schema.entries.id, created.entry.id));
          invalidateArchiveCaches(db);
        }
        return ok(created.entry ?? { itemId: created.item.id }, null, 201);
      }
    }

    const existingEntry = await db
      .select()
      .from(schema.entries)
      .where(eq(schema.entries.itemId, itemId))
      .limit(1);
    if (existingEntry[0]) {
      return ok(existingEntry[0], null, 200);
    }

    const inserted = await db
      .insert(schema.entries)
      .values({
        itemId,
        status: data.status ?? "planned",
        rating: data.rating != null ? String(data.rating) : null,
        progress: data.progress != null ? Number(data.progress) : null,
        progressTotal: data.progressTotal != null ? Number(data.progressTotal) : null,
        totalTimeMin: data.totalTimeMin != null ? Number(data.totalTimeMin) : null,
        startedAt: data.startedAt || null,
        finishedAt: data.finishedAt || null,
        completion: data.completion ?? "none",
        platform: data.platform || null,
        favorite: data.favorite ?? false,
        privateNote: data.privateNote || null,
        source: data.source ?? "manual",
      })
      .returning();

    invalidateArchiveCaches(db);
    return ok(inserted[0], null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
