import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError } from "@/lib/api";
import { ANONLIFE_HEADERS, toCsv } from "@/lib/csv";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { rejectRevokedSession } from "@/lib/session";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const url = new URL(request.url);
    const format = url.searchParams.get("format") ?? "json";
    const sectionParam = url.searchParams.get("section");

    if (sectionParam && sectionParam !== "all" && !(sectionParam in SECTIONS)) {
      return fail("INVALID_SECTION", "不支持的库类型", 400);
    }

    const section =
      sectionParam && sectionParam !== "all" ? (sectionParam as SectionKey) : undefined;
    const sectionTypes = section ? SECTIONS[section].types : undefined;
    const dateTag = new Date().toISOString().slice(0, 10);
    const filePrefix = section ? `anon-life-${section}-${dateTag}` : `anon-life-${dateTag}`;
    const db = await getDb();

    if (format === "csv") {
      const baseQuery = db
        .select({
          entry: schema.entries,
          item: schema.items,
          game: schema.gameDetails,
          video: schema.videoDetails,
          book: schema.bookDetails,
        })
        .from(schema.entries)
        .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
        .leftJoin(schema.gameDetails, eq(schema.gameDetails.itemId, schema.items.id))
        .leftJoin(schema.videoDetails, eq(schema.videoDetails.itemId, schema.items.id))
        .leftJoin(schema.bookDetails, eq(schema.bookDetails.itemId, schema.items.id));

      const rows = sectionTypes
        ? await baseQuery.where(inArray(schema.items.type, sectionTypes))
        : await baseQuery;

      const csv = toCsv(
        ANONLIFE_HEADERS,
        rows.map((row) => [
          row.item.type,
          row.item.title,
          row.item.originalTitle,
          row.item.year,
          row.entry.status,
          row.entry.rating,
          row.entry.progress,
          row.entry.progressTotal,
          row.entry.totalTimeMin,
          row.entry.startedAt,
          row.entry.finishedAt,
          row.entry.platform ?? row.game?.platforms?.join("|") ?? row.book?.format ?? null,
          row.entry.privateNote,
        ]),
      );

      return new Response(`\uFEFF${csv}`, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${filePrefix}.csv"`,
        },
      });
    }

    if (sectionTypes) {
      const items = await db
        .select()
        .from(schema.items)
        .where(inArray(schema.items.type, sectionTypes));
      const itemIds = items.map((item) => item.id);

      const [externalIds, gameDetails, videoDetails, bookDetails, itemPersons, entries] = itemIds.length
        ? await Promise.all([
            db.select().from(schema.externalIds).where(inArray(schema.externalIds.itemId, itemIds)),
            db.select().from(schema.gameDetails).where(inArray(schema.gameDetails.itemId, itemIds)),
            db.select().from(schema.videoDetails).where(inArray(schema.videoDetails.itemId, itemIds)),
            db.select().from(schema.bookDetails).where(inArray(schema.bookDetails.itemId, itemIds)),
            db.select().from(schema.itemPersons).where(inArray(schema.itemPersons.itemId, itemIds)),
            db.select().from(schema.entries).where(inArray(schema.entries.itemId, itemIds)),
          ])
        : [[], [], [], [], [], []];

      const entryIds = entries.map((entry) => entry.id);
      const personIds = [...new Set(itemPersons.map((row) => row.personId))];

      const [logs, reviews, collectionEntries, persons] = await Promise.all([
        entryIds.length
          ? db.select().from(schema.logs).where(inArray(schema.logs.entryId, entryIds))
          : Promise.resolve([]),
        entryIds.length
          ? db.select().from(schema.reviews).where(inArray(schema.reviews.entryId, entryIds))
          : Promise.resolve([]),
        entryIds.length
          ? db.select().from(schema.collectionEntries).where(inArray(schema.collectionEntries.entryId, entryIds))
          : Promise.resolve([]),
        personIds.length
          ? db.select().from(schema.persons).where(inArray(schema.persons.id, personIds))
          : Promise.resolve([]),
      ]);

      const collectionIds = [...new Set(collectionEntries.map((row) => row.collectionId))];
      const collections = collectionIds.length
        ? await db.select().from(schema.collections).where(inArray(schema.collections.id, collectionIds))
        : [];

      const payload = {
        app: "anon-life",
        version: 2,
        section,
        exportedAt: new Date().toISOString(),
        tables: {
          items,
          externalIds,
          gameDetails,
          videoDetails,
          bookDetails,
          persons,
          itemPersons,
          entries,
          logs,
          reviews,
          collections,
          collectionEntries,
          linkedAccounts: [],
        },
      };

      return new Response(JSON.stringify(payload, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${filePrefix}.json"`,
        },
      });
    }

    const [
      items,
      externalIds,
      gameDetails,
      videoDetails,
      bookDetails,
      persons,
      itemPersons,
      entries,
      logs,
      reviews,
      collections,
      collectionEntries,
      linkedAccounts,
      tasks,
      taskSubtasks,
      memos,
      memoRelations,
      documents,
      attachments,
      focusAreas,
      goals,
      keyResults,
      projects,
      habits,
      habitLogs,
      periodicReviews,
      financeTransactions,
      financeBudgets,
      assets,
      bodyMetrics,
      exerciseLibrary,
      workoutLogs,
      focusSessions,
      shopRewards,
      coinLedger,
    ] = await Promise.all([
      db.select().from(schema.items),
      db.select().from(schema.externalIds),
      db.select().from(schema.gameDetails),
      db.select().from(schema.videoDetails),
      db.select().from(schema.bookDetails),
      db.select().from(schema.persons),
      db.select().from(schema.itemPersons),
      db.select().from(schema.entries),
      db.select().from(schema.logs),
      db.select().from(schema.reviews),
      db.select().from(schema.collections),
      db.select().from(schema.collectionEntries),
      db.select().from(schema.linkedAccounts),
      db.select().from(schema.tasks),
      db.select().from(schema.taskSubtasks),
      db.select().from(schema.memos),
      db.select().from(schema.memoRelations),
      db.select().from(schema.documents),
      db.select().from(schema.attachments),
      db.select().from(schema.focusAreas),
      db.select().from(schema.goals),
      db.select().from(schema.keyResults),
      db.select().from(schema.projects),
      db.select().from(schema.habits),
      db.select().from(schema.habitLogs),
      db.select().from(schema.periodicReviews),
      db.select().from(schema.financeTransactions),
      db.select().from(schema.financeBudgets),
      db.select().from(schema.assets),
      db.select().from(schema.bodyMetrics),
      db.select().from(schema.exerciseLibrary),
      db.select().from(schema.workoutLogs),
      db.select().from(schema.focusSessions),
      db.select().from(schema.shopRewards),
      db.select().from(schema.coinLedger),
    ]);

    const payload = {
      app: "anon-life",
      version: 3,
      section: "all",
      exportedAt: new Date().toISOString(),
      tables: {
        items,
        externalIds,
        gameDetails,
        videoDetails,
        bookDetails,
        persons,
        itemPersons,
        entries,
        logs,
        reviews,
        collections,
        collectionEntries,
        linkedAccounts,
        tasks,
        taskSubtasks,
        memos,
        memoRelations,
        documents,
        attachments,
        focusAreas,
        goals,
        keyResults,
        projects,
        habits,
        habitLogs,
        periodicReviews,
        financeTransactions,
        financeBudgets,
        assets,
        bodyMetrics,
        exerciseLibrary,
        workoutLogs,
        focusSessions,
        shopRewards,
        coinLedger,
      },
    };

    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${filePrefix}.json"`,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
