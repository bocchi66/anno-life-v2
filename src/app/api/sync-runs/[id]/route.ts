import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok } from "@/lib/api";
import { isJobRunning } from "@/jobs/runner";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.id, id)).limit(1);
    if (!rows[0]) return fail("NOT_FOUND", "任务不存在", 404);
    return ok({ ...rows[0], running: isJobRunning(id) });
  } catch (error) {
    return handleRouteError(error);
  }
}
