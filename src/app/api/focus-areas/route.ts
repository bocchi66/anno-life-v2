import { getDb, schema } from "@/db";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { listFocusAreas } from "@/lib/goals";
import { focusAreaCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "1";
    const rows = await listFocusAreas(includeArchived);
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = focusAreaCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.focusAreas)
      .values({
        name: data.name,
        description: data.description ?? null,
        color: data.color,
        icon: data.icon ?? null,
        sortOrder: data.sortOrder,
      })
      .returning();

    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
