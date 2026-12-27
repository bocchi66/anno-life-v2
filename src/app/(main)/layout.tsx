import { count, eq, inArray } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/session";
import { statusCounts } from "@/lib/stats";
import { ensureSchedulerStarted } from "@/jobs/bootstrap";
import { getWorkbenchPreferences } from "@/lib/settings";
import { DEFAULT_WORKBENCH_PREFERENCES } from "@/lib/workbench-prefs";
import type { SectionKey } from "@/lib/media";

import { getPerfBucket } from "@/lib/perf-cache";

async function loadWorkbenchCounts() {
  try {
    const db = await getDb();
    const bucket = getPerfBucket(db, true);
    if (bucket.openTasksCount !== undefined && bucket.unarchivedMemosCount !== undefined) {
      return {
        openTasks: bucket.openTasksCount,
        memos: bucket.unarchivedMemosCount,
      };
    }

    const genBefore = bucket.workbenchCountsGen;
    const [openTasks, memos] = await Promise.all([
      bucket.openTasksCount !== undefined
        ? Promise.resolve(bucket.openTasksCount)
        : db
            .select({ value: count() })
            .from(schema.tasks)
            .where(inArray(schema.tasks.status, ["todo", "in_progress"]))
            .then((r) => Number(r[0]?.value ?? 0)),
      bucket.unarchivedMemosCount !== undefined
        ? Promise.resolve(bucket.unarchivedMemosCount)
        : db
            .select({ value: count() })
            .from(schema.memos)
            .where(eq(schema.memos.archived, false))
            .then((r) => Number(r[0]?.value ?? 0)),
    ]);

    if (bucket.workbenchCountsGen === genBefore) {
      bucket.openTasksCount = openTasks;
      bucket.unarchivedMemosCount = memos;
    }
    return { openTasks, memos };
  } catch {
    return { openTasks: 0, memos: 0 };
  }
}

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  void ensureSchedulerStarted();
  const [counts, workbenchCounts, prefs] = await Promise.all([
    statusCounts().catch(
      () => ({ games: {}, movies: {}, anime: {}, books: {} }) as Record<SectionKey, Record<string, number>>,
    ),
    loadWorkbenchCounts(),
    getWorkbenchPreferences().catch(() => DEFAULT_WORKBENCH_PREFERENCES),
  ]);

  return (
    <AppShell counts={counts} workbenchCounts={workbenchCounts} prefs={prefs}>
      {children}
    </AppShell>
  );
}
