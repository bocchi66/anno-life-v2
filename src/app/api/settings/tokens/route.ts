import { handleRouteError, ok, readJson } from "@/lib/api";
import { createApiToken, listApiTokens } from "@/lib/api-tokens";
import { rejectRevokedSession } from "@/lib/session";
import { apiTokenCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const tokens = await listApiTokens();
    return ok(tokens);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const raw = await readJson<unknown>(request);
    const data = apiTokenCreateSchema.parse(raw);
    const created = await createApiToken(data);
    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
