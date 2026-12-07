import { AppShell } from "@/components/app-shell";
import { requireSession } from "@/lib/session";
import { statusCounts } from "@/lib/stats";
import { ensureSchedulerStarted } from "@/jobs/bootstrap";
import type { SectionKey } from "@/lib/media";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  void ensureSchedulerStarted();
  const counts = await statusCounts().catch(
    () => ({ games: {}, movies: {}, anime: {}, books: {} }) as Record<SectionKey, Record<string, number>>,
  );

  return <AppShell counts={counts}>{children}</AppShell>;
}
