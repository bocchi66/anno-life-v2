import type { CoinLedgerEntry, FocusSessionStatus, ShopReward } from "@/db/schema";
import {
  DEFAULT_FOCUS_COIN_CONFIG,
  calculateFocusCoinsWithConfig,
  type FocusCoinConfig,
} from "@/lib/focus-config";
import type {
  FocusProjectOption,
  FocusSessionWithLinks,
  FocusSummary,
  FocusTaskOption,
} from "@/lib/focus";

export type { FocusCoinConfig };
export { DEFAULT_FOCUS_COIN_CONFIG };

export type FocusSummaryData = FocusSummary;
export type TaskOption = FocusTaskOption;
export type ProjectOption = FocusProjectOption;

export interface FocusSessionItem {
  id: string;
  title: string;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string | null;
  projectTitle: string | null;
  plannedMin: number;
  durationMin: number;
  status: FocusSessionStatus;
  coinsEarned: number;
  startedAt: string;
  endedAt: string;
  note: string | null;
  createdAt: string;
}

export interface ShopRewardItem {
  id: string;
  title: string;
  description: string | null;
  costCoins: number;
  stock: number | null;
  redeemedCount: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CoinLedgerItem {
  id: string;
  delta: number;
  reason: string;
  sourceType: string;
  sourceId: string | null;
  createdAt: string;
}

export const POMODORO_PRESETS = [15, 25, 45, 60] as const;

export const COIN_SOURCE_META: Record<string, { label: string; toneClass: string }> = {
  focus: {
    label: "专注奖励",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  shop_redeem: {
    label: "商店兑换",
    toneClass:
      "border-[var(--primitive-accent-border)] bg-[var(--primitive-accent-surface)] text-[var(--accent)]",
  },
  habit: {
    label: "习惯奖励",
    toneClass: "border-line bg-surface-2 text-ink",
  },
  task: {
    label: "待办奖励",
    toneClass: "border-line bg-surface-2 text-ink",
  },
  manual: {
    label: "手动调整",
    toneClass: "border-line bg-surface text-muted",
  },
};

export function calculateFocusCoinsPreview(
  durationMin: number,
  status: FocusSessionStatus,
  config: FocusCoinConfig = DEFAULT_FOCUS_COIN_CONFIG,
): number {
  return calculateFocusCoinsWithConfig(durationMin, status, config);
}

export function serializeFocusSession(row: FocusSessionWithLinks): FocusSessionItem {
  return {
    id: row.id,
    title: row.title,
    taskId: row.taskId ?? null,
    taskTitle: row.taskTitle ?? null,
    projectId: row.projectId ?? null,
    projectTitle: row.projectTitle ?? null,
    plannedMin: row.plannedMin,
    durationMin: row.durationMin,
    status: row.status,
    coinsEarned: row.coinsEarned,
    startedAt: new Date(row.startedAt).toISOString(),
    endedAt: new Date(row.endedAt).toISOString(),
    note: row.note ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function serializeShopReward(row: ShopReward): ShopRewardItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    costCoins: row.costCoins,
    stock: row.stock ?? null,
    redeemedCount: row.redeemedCount,
    archived: row.archived,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeCoinLedgerEntry(row: CoinLedgerEntry): CoinLedgerItem {
  return {
    id: row.id,
    delta: row.delta,
    reason: row.reason,
    sourceType: row.sourceType,
    sourceId: row.sourceId ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}
