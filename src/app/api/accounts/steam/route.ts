import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { linkSteamAccount, refreshSteamProfile } from "@/jobs/runner";
import { getProviderCredentials } from "@/lib/settings";
import { steamAccountSchema } from "@/lib/validation";

export async function GET() {
  try {
    const account = await refreshSteamProfile();
    const creds = await getProviderCredentials();
    return ok({ account, hasApiKey: Boolean(creds.steamApiKey) });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = steamAccountSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail("VALIDATION_ERROR", "请填写 SteamID 或个人主页链接", 422);
    const player = await linkSteamAccount(parsed.data.steamIdOrUrl);
    return ok(player);
  } catch (error) {
    return handleRouteError(error);
  }
}
