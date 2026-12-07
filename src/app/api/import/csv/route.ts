import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok } from "@/lib/api";
import { createItemFromMetadata } from "@/lib/items";
import { ANONLIFE_HEADERS, normalizeStatus, normalizeType, parseCsv } from "@/lib/csv";
import { MEDIA_TYPES } from "@/lib/media";
import type { EntryStatus, MediaType } from "@/db/schema";
import type { NormalizedItem } from "@/providers/types";

function pick(record: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key.toLowerCase()];
    if (value !== undefined && value !== "") return value;
  }
  return "";
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    const format = String(form.get("format") ?? "anonlife").toLowerCase();
    if (!(file instanceof File)) return fail("VALIDATION_ERROR", "请上传 CSV 文件", 422);
    if (file.size > 8 * 1024 * 1024) return fail("PAYLOAD_TOO_LARGE", "文件过大（上限 8MB）", 413);

    const text = await file.text();
    const rows = parseCsv(text);
    if (rows.length < 2) return fail("VALIDATION_ERROR", "CSV 文件没有数据行", 422);

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const records = rows.slice(1, 5001).map((row) => {
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        record[header] = (row[index] ?? "").trim();
      });
      return record;
    });

    const db = await getDb();
    let created = 0;
    let skipped = 0;
    let failed = 0;

    for (const record of records) {
      try {
        let type: MediaType | null = null;
        let status: EntryStatus = "planned";
        let title = "";
        let rating: number | null = null;
        let year: number | null = null;
        let progress: number | null = null;
        let progressTotal: number | null = null;
        let totalTimeMin: number | null = null;
        let startedAt: string | null = null;
        let finishedAt: string | null = null;
        let platform: string | null = null;
        let note: string | null = null;
        let isbn13: string | null = null;
        let isbn10: string | null = null;
        let pageCount: number | null = null;

        if (format === "goodreads") {
          title = pick(record, "title");
          type = "book";
          const shelf = pick(record, "exclusive shelf", "bookshelves").toLowerCase();
          status =
            shelf === "read"
              ? "completed"
              : shelf === "currently-reading"
                ? "in_progress"
                : "planned";
          const rawRating = Number(pick(record, "my rating"));
          rating = rawRating > 0 ? rawRating * 2 : null;
          const pages = Number(pick(record, "number of pages"));
          pageCount = Number.isFinite(pages) && pages > 0 ? pages : null;
          progressTotal = pageCount;
          const dateRead = pick(record, "date read");
          if (dateRead) {
            const parsed = new Date(dateRead);
            if (!Number.isNaN(parsed.getTime())) finishedAt = parsed.toISOString().slice(0, 10);
          }
          isbn13 = pick(record, "isbn13") || null;
          isbn10 = pick(record, "isbn") || null;
          note = pick(record, "my review") || null;
        } else if (format === "generic") {
          title = pick(record, "title", "name");
          type = (normalizeType(pick(record, "type")) as MediaType | null) ?? "book";
          status = (normalizeStatus(pick(record, "status")) as EntryStatus | null) ?? "planned";
          const rawRating = Number(pick(record, "rating"));
          rating = Number.isFinite(rawRating) && rawRating > 0 ? rawRating : null;
          year = Number(pick(record, "year")) || null;
        } else {
          title = pick(record, "title");
          type = (normalizeType(pick(record, "type")) as MediaType | null) ?? null;
          status = (normalizeStatus(pick(record, "status")) as EntryStatus | null) ?? "planned";
          const rawRating = Number(pick(record, "rating"));
          rating = Number.isFinite(rawRating) && rawRating > 0 ? rawRating : null;
          year = Number(pick(record, "year")) || null;
          progress = Number(pick(record, "progress")) || null;
          progressTotal = Number(pick(record, "progress_total")) || null;
          totalTimeMin = Number(pick(record, "total_time_min")) || null;
          startedAt = pick(record, "started_at") || null;
          finishedAt = pick(record, "finished_at") || null;
          platform = pick(record, "platform") || null;
          note = pick(record, "private_note") || null;
        }

        if (!title || !type || !MEDIA_TYPES.includes(type)) {
          skipped += 1;
          continue;
        }

        const meta: NormalizedItem = {
          provider: "manual",
          externalId: crypto.randomUUID(),
          type,
          title,
          originalTitle: pick(record, "original_title") || undefined,
          releaseDate: year ? `${year}-01-01` : undefined,
          year: year ?? undefined,
          details:
            type === "book"
              ? { book: { isbn13: isbn13 ?? undefined, isbn10: isbn10 ?? undefined, pageCount: pageCount ?? undefined } }
              : undefined,
        };

        const { item, entry } = await createItemFromMetadata(meta, {
          status,
          entry: {
            rating: rating !== null ? String(rating) : null,
            progress,
            progressTotal,
            totalTimeMin,
            startedAt,
            finishedAt,
            platform,
            privateNote: note,
            source: "csv_import",
          },
        });

        if (!entry) {
          skipped += 1;
          continue;
        }
        created += 1;
        void item;
      } catch (error) {
        failed += 1;
        console.error("[csv.import]", error);
      }
    }

    const run = await db
      .insert(schema.syncRuns)
      .values({
        kind: "csv.import",
        status: failed > 0 ? "partial" : "success",
        startedAt: new Date(),
        finishedAt: new Date(),
        stats: { total: records.length, created, skipped, failed, format },
        log: `CSV 导入：新增 ${created}，跳过 ${skipped}，失败 ${failed}`,
      })
      .returning();

    return ok({ created, skipped, failed, total: records.length, syncRunId: run[0]?.id });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET() {
  return ok({ headers: ANONLIFE_HEADERS });
}
