import type { FocusSessionStatus } from "@/db/schema";

export interface FocusCoinConfig {
  coinsPerMinute: number;
  minMinutesForCoins: number;
  abortedCoinRatioPercent: number;
}

export const FOCUS_MIN_COINS_PER_MIN = 1;
export const FOCUS_MAX_COINS_PER_MIN = 100;
export const FOCUS_MIN_THRESHOLD_MINUTES = 1;
export const FOCUS_MAX_THRESHOLD_MINUTES = 480;
export const FOCUS_MIN_ABORTED_RATIO = 0;
export const FOCUS_MAX_ABORTED_RATIO = 100;

export const DEFAULT_FOCUS_COIN_CONFIG: FocusCoinConfig = {
  coinsPerMinute: 1,
  minMinutesForCoins: 10,
  abortedCoinRatioPercent: 50,
};

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeFocusCoinConfig(raw: unknown): FocusCoinConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_FOCUS_COIN_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    coinsPerMinute: clampInt(
      obj.coinsPerMinute,
      FOCUS_MIN_COINS_PER_MIN,
      FOCUS_MAX_COINS_PER_MIN,
      DEFAULT_FOCUS_COIN_CONFIG.coinsPerMinute,
    ),
    minMinutesForCoins: clampInt(
      obj.minMinutesForCoins,
      FOCUS_MIN_THRESHOLD_MINUTES,
      FOCUS_MAX_THRESHOLD_MINUTES,
      DEFAULT_FOCUS_COIN_CONFIG.minMinutesForCoins,
    ),
    abortedCoinRatioPercent: clampInt(
      obj.abortedCoinRatioPercent,
      FOCUS_MIN_ABORTED_RATIO,
      FOCUS_MAX_ABORTED_RATIO,
      DEFAULT_FOCUS_COIN_CONFIG.abortedCoinRatioPercent,
    ),
  };
}

export function parseFocusCoinConfig(raw: unknown): FocusCoinConfig {
  if (raw === null || raw === undefined || raw === "") {
    return { ...DEFAULT_FOCUS_COIN_CONFIG };
  }
  if (typeof raw === "string") {
    try {
      return normalizeFocusCoinConfig(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_FOCUS_COIN_CONFIG };
    }
  }
  return normalizeFocusCoinConfig(raw);
}

export function serializeFocusCoinConfig(config: FocusCoinConfig): string {
  return JSON.stringify(normalizeFocusCoinConfig(config));
}

export function calculateFocusCoinsWithConfig(
  durationMin: number,
  status: FocusSessionStatus,
  config: FocusCoinConfig = DEFAULT_FOCUS_COIN_CONFIG,
): number {
  const normalized = normalizeFocusCoinConfig(config);
  const safeMin = Math.max(0, Math.round(durationMin));
  if (safeMin < normalized.minMinutesForCoins) {
    return 0;
  }
  const base = safeMin * normalized.coinsPerMinute;
  if (status === "completed") {
    return base;
  }
  return Math.floor((base * normalized.abortedCoinRatioPercent) / 100);
}
