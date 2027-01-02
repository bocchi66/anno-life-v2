import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectDetailView } from "@/features/goals/project-detail-view";
import {
  serializeFocusArea,
  serializeGoal,
  serializeProjectDetail,
} from "@/features/goals/types";
import {
  getProjectDetail,
  listFocusAreas,
  listGoalsWithDetails,
  listProjectsWithStats,
} from "@/lib/goals";
import { getTaskCategories } from "@/lib/settings";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "项目详情" };
export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [detail, areas, goals, projects, taskCategories] = await Promise.all([
    getProjectDetail(id).catch(() => null),
    listFocusAreas().catch(() => []),
    listGoalsWithDetails().catch(() => []),
    listProjectsWithStats().catch(() => []),
    getTaskCategories().catch(() => undefined),
  ]);

  if (!detail) notFound();

  return (
    <ProjectDetailView
      initialDetail={serializeProjectDetail(detail)}
      areas={areas.map(serializeFocusArea)}
      goals={goals.map(serializeGoal)}
      initialCategories={taskCategories}
      projectOptions={projects
        .filter((p) => p.status !== "archived")
        .map((p) => ({ id: p.id, title: p.title, goalId: p.goalId }))}
      goalOptions={goals
        .filter((g) => g.status !== "archived")
        .map((g) => ({ id: g.id, title: g.title }))}
    />
  );
}
