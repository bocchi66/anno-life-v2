import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok } from "@/lib/api";
import { setSettings } from "@/lib/settings";

const ALLOWED_PROVIDERS = new Set(["steam", "bangumi"]);

type Ctx = { params: Promise<{ provider: string }> };

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { provider } = await ctx.params;
    if (!ALLOWED_PROVIDERS.has(provider)) {
      return fail("INVALID_PROVIDER", "不支持的账号类型", 400);
    }

    const db = await getDb();
    await db
      .delete(schema.linkedAccounts)
      .where(eq(schema.linkedAccounts.provider, provider));

    if (provider === "steam") {
      await setSettings({ "steam.id": "", "steam.vanity": "" });
    }

    return ok({ unlinked: true, provider });
  } catch (error) {
    return handleRouteError(error);
  }
}
