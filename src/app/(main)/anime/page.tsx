import type { Metadata } from "next";
import { SectionPage } from "@/features/library/section-page";

export const metadata: Metadata = { title: "动漫" };
export const dynamic = "force-dynamic";

export default async function AnimePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SectionPage sectionKey="anime" searchParams={await searchParams} />;
}
