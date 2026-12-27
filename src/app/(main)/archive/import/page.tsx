import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ImportCenter } from "@/features/import/import-center";
import { getProviderCredentials } from "@/lib/settings";

export const metadata: Metadata = { title: "导入中心" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const db = await getDb();
  const creds = await getProviderCredentials();
  const [steam] = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "steam"))
    .limit(1);
  const [bangumi] = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "bangumi"))
    .limit(1);
  const runs = await db
    .select()
    .from(schema.syncRuns)
    .orderBy(desc(schema.syncRuns.createdAt))
    .limit(8);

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
