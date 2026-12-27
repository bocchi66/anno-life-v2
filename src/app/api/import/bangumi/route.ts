import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { createSyncRun, launch, runBangumiImport } from "@/jobs/runner";
import { hasActiveRun } from "@/jobs/scheduler";
import { z } from "zod";

const schema = z.object({ username: z.string().trim().min(1).max(64) });

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return fail("VALIDATION_ERROR", "请填写 Bangumi 用户名", 422);

    if (await hasActiveRun(["bangumi.import"])) {
      return fail("CONFLICT", "已有 Bangumi 导入任务正在运行，请等待完成", 409);
    }

    const run = await createSyncRun("bangumi.import");
    launch(run.id, () => runBangumiImport(run.id, parsed.data.username));
    return ok({ syncRunId: run.id }, null, 202);
  } catch (error) {
    return handleRouteError(error);
  }
}
