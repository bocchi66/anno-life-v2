import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { rejectRevokedSession } from "@/lib/session";
import { getTikHubApiKey } from "@/lib/settings";
import { testTikHubConnection, TikHubError } from "@/lib/tikhub";

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<{ apiKey?: unknown }>(request).catch(() => ({ apiKey: undefined }));
    const draftKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
    const apiKey = draftKey && !draftKey.includes("•") ? draftKey : await getTikHubApiKey();

    if (!apiKey) {
      return fail("TIKHUB_KEY_MISSING", "请先输入或保存 TikHub API Key", 400);
    }

    const result = await testTikHubConnection(apiKey);
    return ok(result);
  } catch (error) {
    if (error instanceof TikHubError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
