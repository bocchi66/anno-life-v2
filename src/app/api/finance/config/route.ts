import { handleRouteError, ok, readJson } from "@/lib/api";
import { getFinanceConfigWithUsage, mutateFinanceConfig } from "@/lib/finance";
import { rejectRevokedSession } from "@/lib/session";
import { financeConfigActionSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const bundle = await getFinanceConfigWithUsage();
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
    const parsed = financeConfigActionSchema.parse(raw);
    const bundle = await mutateFinanceConfig(parsed);
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}
