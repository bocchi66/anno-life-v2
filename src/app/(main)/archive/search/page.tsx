import type { Metadata } from "next";
import { SearchView } from "@/features/search/search-view";
import { mediaTypeSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "搜索添加" };
export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const { q, type } = await searchParams;
  const parsed = mediaTypeSchema.safeParse(type);
  return (
    <SearchView
      initialType={parsed.success ? parsed.data : "game"}
      initialQuery={q ?? ""}
    />
  );
}
