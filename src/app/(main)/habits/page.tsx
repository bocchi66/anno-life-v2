import type { Metadata } from "next";
import { serializeFocusArea } from "@/features/goals/types";
import { HabitsWorkspace } from "@/features/habits/habits-workspace";
import { serializeHabit } from "@/features/habits/types";
import { listFocusAreas } from "@/lib/goals";
import { computeHabitOverviewStats, listHabitsWithProgress } from "@/lib/habits";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "习惯打卡" };
export const dynamic = "force-dynamic";

export default async function HabitsPage() {
  const todayYmd = todayISO();
  const [habits, areas] = await Promise.all([
    listHabitsWithProgress({ includeArchived: true, todayYmd }),
    listFocusAreas(),
  ]);
  const stats = computeHabitOverviewStats(
    habits.filter((h) => !h.archived),
    todayYmd,
  );

  return (
    <HabitsWorkspace
      initialHabits={habits.map(serializeHabit)}
      initialStats={stats}
      areas={areas.map(serializeFocusArea)}
      todayYmd={todayYmd}
    />
  );
}
