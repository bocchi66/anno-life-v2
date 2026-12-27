import type { Metadata } from "next";
import { GoalsWorkspace } from "@/features/goals/goals-workspace";
import { serializeFocusArea, serializeGoal } from "@/features/goals/types";
import { listFocusAreas, listGoalsWithDetails, listProjectsWithStats } from "@/lib/goals";

export const metadata: Metadata = { title: "目标 OKR" };
export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const [areas, goals, projects] = await Promise.all([
    listFocusAreas(),
    listGoalsWithDetails(),
    listProjectsWithStats(),
  ]);

  return (
    <GoalsWorkspace
      initialAreas={areas.map(serializeFocusArea)}
      initialGoals={goals.map(serializeGoal)}
      projectCountTotal={projects.length}
    />
  );
}
