import type { Metadata } from "next";
import { SectionPage } from "@/features/library/section-page";

export const metadata: Metadata = { title: "影视" };
export const dynamic = "force-dynamic";

export default async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SectionPage sectionKey="movies" searchParams={await searchParams} />;
}
