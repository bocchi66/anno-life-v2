import type { Metadata } from "next";
import { HealthWorkspace } from "@/features/health/health-workspace";
import { serializeExercise, serializeWorkoutLog } from "@/features/health/types";
import { todayISO } from "@/lib/utils";
import { getWellnessOverview } from "@/lib/wellness";

export const metadata: Metadata = { title: "健康账户" };
export const dynamic = "force-dynamic";

export default async function HealthPage() {
  const todayYmd = todayISO();
  const overview = await getWellnessOverview(30, todayYmd);

  return (
    <HealthWorkspace
      todayYmd={todayYmd}
      initialMetrics={overview.metrics}
      initialExercises={overview.exercises.map(serializeExercise)}
      initialWorkouts={overview.workouts.map(serializeWorkoutLog)}
      initialSummary={overview.summary}
    />
  );
}
