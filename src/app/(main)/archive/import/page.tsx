import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ImportCenter } from "@/features/import/import-center";
import { getProviderCredentials } from "@/lib/settings";

export const metadata: Metadata = { title: "导入中心" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const db = await getDb();
  const [creds, linkedAccountRows, runs] = await Promise.all([
    getProviderCredentials(),
    db.select().from(schema.linkedAccounts),
    db
      .select()
      .from(schema.syncRuns)
      .orderBy(desc(schema.syncRuns.createdAt))
      .limit(8),
  ]);
  const steam = linkedAccountRows.find((a) => a.provider === "steam");
  const bangumi = linkedAccountRows.find((a) => a.provider === "bangumi");

  return (
    <ImportCenter
      steamAccount={
        steam
          ? {
              externalUserId: steam.externalUserId,
              displayName: steam.displayName,
              avatarUrl: steam.avatarUrl,
              lastSyncedAt: steam.lastSyncedAt?.toISOString() ?? null,
            }
          : null
      }
      bangumiAccount={
        bangumi ? { externalUserId: bangumi.externalUserId, displayName: bangumi.displayName } : null
      }
      hasSteamKey={Boolean(creds.steamApiKey)}
      recentRuns={runs.map((run) => ({
        ...run,
        createdAt: run.createdAt.toISOString(),
        startedAt: run.startedAt?.toISOString() ?? null,
        finishedAt: run.finishedAt?.toISOString() ?? null,
      }))}
    />
  );
}
