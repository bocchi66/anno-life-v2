import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handleRouteError, ok } from "@/lib/api";

export async function GET() {
  try {
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.syncRuns)
      .orderBy(desc(schema.syncRuns.createdAt))
      .limit(20);
    return ok(rows);
  } catch (error) {
    return handleRouteError(error);
  }
}
