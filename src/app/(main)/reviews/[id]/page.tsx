import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewEditorView } from "@/features/reviews/review-editor-view";
import { serializePeriodicReview } from "@/features/reviews/types";
import { getPeriodicReviewById } from "@/lib/periodic-reviews";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "复盘详情" };
export const dynamic = "force-dynamic";

export default async function ReviewDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const review = await getPeriodicReviewById(id).catch(() => null);
  if (!review) notFound();

  return <ReviewEditorView initialReview={serializePeriodicReview(review)} />;
}
