import type { Metadata } from "next";
import { count } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { GoalsWorkspace } from "@/features/goals/goals-workspace";
import { serializeFocusArea, serializeGoal } from "@/features/goals/types";
import { listFocusAreas, listGoalsWithDetails } from "@/lib/goals";

export const metadata: Metadata = { title: "目标 OKR" };
export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const db = await getDb();
  const [areas, goals, [{ value: projectCountTotal }]] = await Promise.all([
    listFocusAreas(),
    listGoalsWithDetails(),
    db.select({ value: count() }).from(schema.projects),
  ]);

  return (
    <GoalsWorkspace
      initialAreas={areas.map(serializeFocusArea)}
      initialGoals={goals.map(serializeGoal)}
      projectCountTotal={Number(projectCountTotal ?? 0)}
    />
  );
}
