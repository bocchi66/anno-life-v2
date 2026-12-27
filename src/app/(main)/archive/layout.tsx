import { ArchiveSubnav } from "@/components/archive-subnav";
import { statusCounts } from "@/lib/stats";
import type { SectionKey } from "@/lib/media";

export default async function ArchiveLayout({ children }: { children: React.ReactNode }) {
  const counts = await statusCounts().catch(
    () => ({ games: {}, movies: {}, anime: {}, books: {} }) as Record<SectionKey, Record<string, number>>,
  );

  return (
    <>
      <ArchiveSubnav counts={counts} />
      {children}
    </>
  );
}
