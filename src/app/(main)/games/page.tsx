import type { Metadata } from "next";
import { SectionPage } from "@/features/library/section-page";

export const metadata: Metadata = { title: "游戏" };
export const dynamic = "force-dynamic";

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SectionPage sectionKey="games" searchParams={await searchParams} />;
}
