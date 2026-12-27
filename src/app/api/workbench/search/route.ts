import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handleRouteError, ok } from "@/lib/api";

function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const raw = (url.searchParams.get("q") ?? "").trim();
    const pattern = raw ? `%${escapeLike(raw)}%` : null;
    const db = await getDb();

    const [items, tasks, memos, documents, goals, projects, habits, reviews, assets, rewards] =
      await Promise.all([
      db
        .select({
          id: schema.items.id,
          title: schema.items.title,
          originalTitle: schema.items.originalTitle,
          type: schema.items.type,
          year: schema.items.year,
        })
        .from(schema.items)
        .where(
          pattern
            ? or(ilike(schema.items.title, pattern), ilike(schema.items.originalTitle, pattern))
            : undefined,
        )
        .orderBy(desc(schema.items.updatedAt))
        .limit(6),

      db
        .select({
          id: schema.tasks.id,
          title: schema.tasks.title,
          status: schema.tasks.status,
          priority: schema.tasks.priority,
          dueDate: schema.tasks.dueDate,
        })
        .from(schema.tasks)
        .where(
          pattern
            ? or(ilike(schema.tasks.title, pattern), ilike(schema.tasks.description, pattern))
            : inArray(schema.tasks.status, ["todo", "in_progress"]),
        )
        .orderBy(desc(schema.tasks.updatedAt))
        .limit(5),

      db
        .select({
          id: schema.memos.id,
          content: schema.memos.content,
          tags: schema.memos.tags,
          createdAt: schema.memos.createdAt,
        })
        .from(schema.memos)
        .where(
          pattern
            ? and(eq(schema.memos.archived, false), ilike(schema.memos.content, pattern))
            : eq(schema.memos.archived, false),
        )
        .orderBy(desc(schema.memos.pinned), desc(schema.memos.createdAt))
        .limit(5),

      db
        .select({
          id: schema.documents.id,
          title: schema.documents.title,
          category: schema.documents.category,
          updatedAt: schema.documents.updatedAt,
        })
        .from(schema.documents)
        .where(
          pattern
            ? and(
                eq(schema.documents.archived, false),
                or(ilike(schema.documents.title, pattern), ilike(schema.documents.content, pattern)),
              )
            : eq(schema.documents.archived, false),
        )
        .orderBy(desc(schema.documents.updatedAt))
        .limit(5),

      db
        .select({
          id: schema.goals.id,
          title: schema.goals.title,
          status: schema.goals.status,
          progress: schema.goals.progress,
        })
        .from(schema.goals)
        .where(
          pattern
            ? or(ilike(schema.goals.title, pattern), ilike(schema.goals.description, pattern))
            : eq(schema.goals.status, "active"),
        )
        .orderBy(desc(schema.goals.updatedAt))
        .limit(4),

      db
        .select({
          id: schema.projects.id,
          title: schema.projects.title,
          status: schema.projects.status,
        })
        .from(schema.projects)
        .where(
          pattern
            ? or(ilike(schema.projects.title, pattern), ilike(schema.projects.description, pattern))
            : inArray(schema.projects.status, ["planned", "active"]),
        )
        .orderBy(desc(schema.projects.updatedAt))
        .limit(4),

      db
        .select({
          id: schema.habits.id,
          title: schema.habits.title,
          frequencyType: schema.habits.frequencyType,
        })
        .from(schema.habits)
        .where(
          pattern
            ? and(eq(schema.habits.archived, false), ilike(schema.habits.title, pattern))
            : eq(schema.habits.archived, false),
        )
        .orderBy(desc(schema.habits.updatedAt))
        .limit(4),

      db
        .select({
          id: schema.periodicReviews.id,
          title: schema.periodicReviews.title,
          periodType: schema.periodicReviews.periodType,
          periodKey: schema.periodicReviews.periodKey,
        })
        .from(schema.periodicReviews)
        .where(
          pattern
            ? or(
                ilike(schema.periodicReviews.title, pattern),
                ilike(schema.periodicReviews.periodKey, pattern),
                ilike(schema.periodicReviews.summaryMd, pattern),
              )
            : undefined,
        )
        .orderBy(desc(schema.periodicReviews.startDate))
        .limit(4),

      db
        .select({
          id: schema.assets.id,
          name: schema.assets.name,
          category: schema.assets.category,
          status: schema.assets.status,
        })
        .from(schema.assets)
        .where(
          pattern
            ? or(
                ilike(schema.assets.name, pattern),
                ilike(schema.assets.brand, pattern),
                ilike(schema.assets.category, pattern),
              )
            : inArray(schema.assets.status, ["in_use", "idle"]),
        )
        .orderBy(desc(schema.assets.updatedAt))
        .limit(4),

      db
        .select({
          id: schema.shopRewards.id,
          title: schema.shopRewards.title,
          costCoins: schema.shopRewards.costCoins,
        })
        .from(schema.shopRewards)
        .where(
          pattern
            ? and(
                eq(schema.shopRewards.archived, false),
                or(
                  ilike(schema.shopRewards.title, pattern),
                  ilike(schema.shopRewards.description, pattern),
                ),
              )
            : eq(schema.shopRewards.archived, false),
        )
        .orderBy(desc(schema.shopRewards.updatedAt))
        .limit(4),
    ]);

    return ok({
      items,
      tasks,
      memos,
      documents,
      goals,
      projects,
      habits,
      reviews,
      assets,
      rewards,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
