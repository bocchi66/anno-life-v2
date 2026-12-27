import { count, eq, inArray } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/session";
import { statusCounts } from "@/lib/stats";
import { ensureSchedulerStarted } from "@/jobs/bootstrap";
import type { SectionKey } from "@/lib/media";

async function loadWorkbenchCounts() {
  try {
    const db = await getDb();
    const [[{ value: openTasks }], [{ value: memos }]] = await Promise.all([
      db
        .select({ value: count() })
        .from(schema.tasks)
        .where(inArray(schema.tasks.status, ["todo", "in_progress"])),
      db
        .select({ value: count() })
        .from(schema.memos)
        .where(eq(schema.memos.archived, false)),
    ]);
    return { openTasks, memos };
  } catch {
    return { openTasks: 0, memos: 0 };
  }
}

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  void ensureSchedulerStarted();
  const [counts, workbenchCounts] = await Promise.all([
    statusCounts().catch(
      () => ({ games: {}, movies: {}, anime: {}, books: {} }) as Record<SectionKey, Record<string, number>>,
    ),
    loadWorkbenchCounts(),
  ]);

  return (
    <AppShell counts={counts} workbenchCounts={workbenchCounts}>
      {children}
    </AppShell>
  );
}
