import { handleRouteError, ok, readJson } from "@/lib/api";
import { adjustCoins, getCoinBalance, listCoinLedger } from "@/lib/focus";
import { coinAdjustSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get("limit") ?? "60");
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
      : 60;
    const [balance, ledger] = await Promise.all([
      getCoinBalance(),
      listCoinLedger(limit),
    ]);
    return ok({ balance, ledger }, { total: ledger.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = coinAdjustSchema.parse(raw);
    const result = await adjustCoins(data);
    return ok(result, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
