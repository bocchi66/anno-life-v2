import type { Metadata } from "next";
import { ReviewsWorkspace } from "@/features/reviews/reviews-workspace";
import { serializePeriodicReview } from "@/features/reviews/types";
import { listPeriodicReviews } from "@/lib/periodic-reviews";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "周期复盘" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const rows = await listPeriodicReviews();
  return (
    <ReviewsWorkspace
      initialReviews={rows.map(serializePeriodicReview)}
      todayYmd={todayISO()}
    />
  );
}
