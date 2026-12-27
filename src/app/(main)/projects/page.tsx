import type { Metadata } from "next";
import { ProjectsWorkspace } from "@/features/goals/projects-workspace";
import {
  serializeFocusArea,
  serializeGoal,
  serializeProject,
} from "@/features/goals/types";
import {
  listFocusAreas,
  listGoalsWithDetails,
  listProjectsWithStats,
} from "@/lib/goals";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "我的项目" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ goalId?: string }>;
}) {
  const params = await searchParams;
  const initialGoalId = params.goalId && isUuid(params.goalId) ? params.goalId : undefined;

  const [projects, areas, goals] = await Promise.all([
    listProjectsWithStats(),
    listFocusAreas(),
    listGoalsWithDetails(),
  ]);

  return (
    <ProjectsWorkspace
      initialProjects={projects.map(serializeProject)}
      areas={areas.map(serializeFocusArea)}
      goals={goals.map(serializeGoal)}
      initialGoalId={initialGoalId}
    />
  );
}
