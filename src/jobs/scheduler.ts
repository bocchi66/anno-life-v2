import { and, desc, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import {
  createSyncRun,
  launch,
  runMetadataRefresh,
  runSteamSync,
} from "./runner";

const globalForScheduler = globalThis as unknown as {
  __anonScheduler?: ReturnType<typeof setInterval>;
  __anonSchedulerStarted?: boolean;
};

const HOUR = 60 * 60 * 1000;

async function lastFinishedRun(kinds: string[]): Promise<Date | null> {
  const db = await getDb();
  const rows = await db
    .select({ finishedAt: schema.syncRuns.finishedAt })
    .from(schema.syncRuns)
    .where(
      and(
        inArray(schema.syncRuns.kind, kinds),
        inArray(schema.syncRuns.status, ["success", "partial"]),
        isNotNull(schema.syncRuns.finishedAt),
      ),
    )
    .orderBy(desc(schema.syncRuns.finishedAt))
    .limit(1);
  return rows[0]?.finishedAt ?? null;
}

export async function hasActiveRun(kinds: string[]): Promise<boolean> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - 4 * HOUR);
  const rows = await db
    .select({ id: schema.syncRuns.id })
    .from(schema.syncRuns)
    .where(
      and(
        inArray(schema.syncRuns.kind, kinds),
        inArray(schema.syncRuns.status, ["queued", "running"]),
        gt(schema.syncRuns.createdAt, cutoff),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function inFailureBackoff(kinds: string[]): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ finishedAt: schema.syncRuns.finishedAt, createdAt: schema.syncRuns.createdAt })
    .from(schema.syncRuns)
    .where(and(inArray(schema.syncRuns.kind, kinds), eq(schema.syncRuns.status, "failed")))
    .orderBy(desc(schema.syncRuns.createdAt))
    .limit(1);
  if (!rows[0]) return false;
  const at = rows[0].finishedAt ?? rows[0].createdAt;
  return Date.now() - at.getTime() < 6 * HOUR;
}

export async function schedulerTick(): Promise<void> {
  try {
    const settings = await getSettings(["sync.steamDaily", "sync.metadataWeekly"]);
    const db = await getDb();

    if (
      settings["sync.steamDaily"] === true &&
      !(await hasActiveRun(["steam.sync", "steam.import"])) &&
      !(await inFailureBackoff(["steam.sync"]))
    ) {
      const accounts = await db
        .select()
        .from(schema.linkedAccounts)
        .where(eq(schema.linkedAccounts.provider, "steam"))
        .limit(1);
      const last = await lastFinishedRun(["steam.sync", "steam.import"]);
      const due = !last || Date.now() - last.getTime() > 20 * HOUR;
      if (accounts[0] && due) {
        const run = await createSyncRun("steam.sync");
        launch(run.id, () => runSteamSync(run.id));
      }
    }

    if (
      settings["sync.metadataWeekly"] === true &&
      !(await hasActiveRun(["metadata.refresh"])) &&
      !(await inFailureBackoff(["metadata.refresh"]))
    ) {
      const last = await lastFinishedRun(["metadata.refresh"]);
      const due = !last || Date.now() - last.getTime() > 6 * 24 * HOUR;
      if (due) {
        const run = await createSyncRun("metadata.refresh");
        launch(run.id, () => runMetadataRefresh(run.id));
      }
    }
  } catch (error) {
    console.error("[scheduler]", error);
  }
}

/** Starts the in-process cron loop once per server process. */
export function startScheduler(): void {
  if (globalForScheduler.__anonSchedulerStarted) return;
  globalForScheduler.__anonSchedulerStarted = true;
  globalForScheduler.__anonScheduler = setInterval(() => void schedulerTick(), HOUR);
  setTimeout(() => void schedulerTick(), 30_000);
  console.log("[anon-life] background scheduler started");
}
