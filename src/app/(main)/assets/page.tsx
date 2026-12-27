import type { Metadata } from "next";
import { AssetsWorkspace } from "@/features/assets/assets-workspace";
import { serializeAsset } from "@/features/assets/types";
import { computeAssetsSummary, listAssetsWithMetrics } from "@/lib/assets";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "物品账户" };
export const dynamic = "force-dynamic";

export default async function AssetsPage() {
  const todayYmd = todayISO();
  const items = await listAssetsWithMetrics({ todayYmd });
  const summary = computeAssetsSummary(items);

  return (
    <AssetsWorkspace
      todayYmd={todayYmd}
      initialItems={items.map(serializeAsset)}
      initialSummary={summary}
    />
  );
}
