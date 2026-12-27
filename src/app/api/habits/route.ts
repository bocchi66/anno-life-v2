import { getDb, schema } from "@/db";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { getHabitWithProgress, listHabitsWithProgress } from "@/lib/habits";
import { habitCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "1";
    const rows = await listHabitsWithProgress({ includeArchived });
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = habitCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.habits)
      .values({
        areaId: data.areaId ?? null,
        title: data.title,
        description: data.description ?? null,
        frequencyType: data.frequencyType,
        targetPerPeriod: data.targetPerPeriod,
        targetDays: data.targetDays,
        unit: data.unit ?? null,
        color: data.color,
        icon: data.icon ?? null,
        sortOrder: data.sortOrder,
      })
      .returning();

    const hydrated = await getHabitWithProgress(created.id, undefined, db);
    return ok(hydrated, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
