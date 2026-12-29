import { handleRouteError, ok, readJson } from "@/lib/api";
import { getAssetConfigWithUsage, mutateAssetConfig } from "@/lib/assets";
import { rejectRevokedSession } from "@/lib/session";
import { assetConfigActionSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const bundle = await getAssetConfigWithUsage();
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const raw = await readJson<unknown>(request);
    const parsed = assetConfigActionSchema.parse(raw);
    const bundle = await mutateAssetConfig(parsed);
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}
