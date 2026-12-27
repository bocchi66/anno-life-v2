import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { createSyncRun, launch, runSteamImport } from "@/jobs/runner";
import { hasActiveRun } from "@/jobs/scheduler";
import { getProviderCredentials } from "@/lib/settings";
import { steamImportSchema } from "@/lib/validation";
import { eq } from "drizzle-orm";

export async function POST(request: Request) {
  try {
    const body = await readJson<Record<string, unknown>>(request).catch(() => ({}));
    const parsed = steamImportSchema.safeParse(body ?? {});
    const rule = parsed.success ? parsed.data.importRule : undefined;

    const creds = await getProviderCredentials();
    if (!creds.steamApiKey) {
      return fail("PROVIDER_NOT_CONFIGURED", "请先在设置页填写 Steam Web API Key", 424);
    }
    const db = await getDb();
    const accounts = await db
      .select()
      .from(schema.linkedAccounts)
      .where(eq(schema.linkedAccounts.provider, "steam"))
      .limit(1);
    if (!accounts[0] && !creds.steamId) {
      return fail("NOT_LINKED", "请先关联 Steam 账号", 400);
    }

    if (await hasActiveRun(["steam.import", "steam.sync"])) {
      return fail("CONFLICT", "已有 Steam 同步任务正在运行，请等待完成", 409);
    }

    const run = await createSyncRun("steam.import");
    launch(run.id, () => runSteamImport(run.id, { skipNoPlaytime: rule?.skipNoPlaytime }));
    return ok({ syncRunId: run.id }, null, 202);
  } catch (error) {
    return handleRouteError(error);
  }
}
