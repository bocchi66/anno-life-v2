import type { Metadata } from "next";
import { FocusWorkspace } from "@/features/focus/focus-workspace";
import {
  serializeCoinLedgerEntry,
  serializeFocusSession,
  serializeShopReward,
} from "@/features/focus/types";
import { getFocusOverview } from "@/lib/focus";
import { getFocusImmersiveState } from "@/lib/focus-immersive-server";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "专注与金币商店" };
export const dynamic = "force-dynamic";

export default async function FocusPage() {
  const todayYmd = todayISO();
  const [overview, immersiveState] = await Promise.all([
    getFocusOverview(todayYmd),
    getFocusImmersiveState(),
  ]);

  return (
    <FocusWorkspace
      todayYmd={todayYmd}
      initialSessions={overview.sessions.map(serializeFocusSession)}
      initialRewards={overview.rewards.map(serializeShopReward)}
      initialLedger={overview.ledger.map(serializeCoinLedgerEntry)}
      initialSummary={overview.summary}
      initialConfig={overview.config}
      initialImmersive={immersiveState}
      tasks={overview.tasks}
      projects={overview.projects}
    />
  );
}
