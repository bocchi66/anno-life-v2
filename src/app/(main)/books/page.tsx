import type { Metadata } from "next";
import { SectionPage } from "@/features/library/section-page";

export const metadata: Metadata = { title: "书籍" };
export const dynamic = "force-dynamic";

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SectionPage sectionKey="books" searchParams={await searchParams} />;
}
