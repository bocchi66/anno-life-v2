import { getDb, schema } from "@/db";
import type { AssetKind, AssetStatus } from "@/db/schema";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { computeAssetMetrics, getAssetsSummary, listAssetsWithMetrics } from "@/lib/assets";
import { assetCreateSchema, assetKindSchema, assetStatusSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const kindRaw = url.searchParams.get("kind");
    const statusRaw = url.searchParams.get("status");
    const kind = assetKindSchema.safeParse(kindRaw).success
      ? (kindRaw as AssetKind)
      : undefined;
    const status = assetStatusSchema.safeParse(statusRaw).success
      ? (statusRaw as AssetStatus)
      : undefined;
    const category = url.searchParams.get("category") || undefined;
    const q = url.searchParams.get("q") || undefined;

    const [items, summary] = await Promise.all([
      listAssetsWithMetrics({ kind, status, category, q }),
      getAssetsSummary(),
    ]);

    return ok({ items, summary }, { total: items.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = assetCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.assets)
      .values({
        name: data.name,
        kind: data.kind,
        status: data.status,
        category: data.category,
        brand: data.brand ?? null,
        purchasePriceCents: data.purchasePriceCents,
        resalePriceCents: data.resalePriceCents ?? null,
        purchaseDate: data.purchaseDate,
        retiredDate: data.retiredDate ?? null,
        warrantyUntil: data.warrantyUntil ?? null,
        note: data.note ?? null,
      })
      .returning();

    return ok({ ...created, ...computeAssetMetrics(created) }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
