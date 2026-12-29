"use client";

import { useEffect, useState } from "react";
import { Coins, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_FOCUS_COIN_CONFIG,
  FOCUS_MAX_ABORTED_RATIO,
  FOCUS_MAX_COINS_PER_MIN,
  FOCUS_MAX_THRESHOLD_MINUTES,
  FOCUS_MIN_ABORTED_RATIO,
  FOCUS_MIN_COINS_PER_MIN,
  FOCUS_MIN_THRESHOLD_MINUTES,
  calculateFocusCoinsWithConfig,
  type FocusCoinConfig,
} from "@/lib/focus-config";
import { cn } from "@/lib/utils";

const COINS_PER_MIN_PRESETS = [1, 2, 3, 5, 10] as const;
const THRESHOLD_MIN_PRESETS = [1, 5, 10, 15, 25] as const;

export function FocusSettingsDialog({
  open,
  onOpenChange,
  config,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: FocusCoinConfig;
  onSaved: (next: FocusCoinConfig) => void;
}) {
  const [coinsPerMin, setCoinsPerMin] = useState(String(config.coinsPerMinute));
  const [minMinutes, setMinMinutes] = useState(String(config.minMinutesForCoins));
  const [abortedRatio, setAbortedRatio] = useState(config.abortedCoinRatioPercent);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCoinsPerMin(String(config.coinsPerMinute));
    setMinMinutes(String(config.minMinutesForCoins));
    setAbortedRatio(config.abortedCoinRatioPercent);
  }, [config, open]);

  const draftConfig: FocusCoinConfig = {
    coinsPerMinute: Math.min(
      FOCUS_MAX_COINS_PER_MIN,
      Math.max(FOCUS_MIN_COINS_PER_MIN, Math.round(Number(coinsPerMin) || 1)),
    ),
    minMinutesForCoins: Math.min(
      FOCUS_MAX_THRESHOLD_MINUTES,
      Math.max(FOCUS_MIN_THRESHOLD_MINUTES, Math.round(Number(minMinutes) || 1)),
    ),
    abortedCoinRatioPercent: Math.min(
      FOCUS_MAX_ABORTED_RATIO,
      Math.max(FOCUS_MIN_ABORTED_RATIO, Math.round(abortedRatio)),
    ),
  };

  async function save(target: FocusCoinConfig, message: string) {
    setSaving(true);
    try {
      const saved = await apiFetch<FocusCoinConfig>("/api/focus/config", {
        method: "PUT",
        ...jsonBody(target),
      });
      onSaved(saved);
      toast.success(message);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存金币规则失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const rate = Math.round(Number(coinsPerMin));
    const threshold = Math.round(Number(minMinutes));
    if (!Number.isFinite(rate) || rate < FOCUS_MIN_COINS_PER_MIN || rate > FOCUS_MAX_COINS_PER_MIN) {
      toast.error(`每分钟金币数需为 ${FOCUS_MIN_COINS_PER_MIN}~${FOCUS_MAX_COINS_PER_MIN} 的整数`);
      return;
    }
    if (
      !Number.isFinite(threshold) ||
      threshold < FOCUS_MIN_THRESHOLD_MINUTES ||
      threshold > FOCUS_MAX_THRESHOLD_MINUTES
    ) {
      toast.error(
        `发放金币最低时长需为 ${FOCUS_MIN_THRESHOLD_MINUTES}~${FOCUS_MAX_THRESHOLD_MINUTES} 分钟的整数`,
      );
      return;
    }
    await save(
      {
        coinsPerMinute: rate,
        minMinutesForCoins: threshold,
        abortedCoinRatioPercent: draftConfig.abortedCoinRatioPercent,
      },
      "专注金币规则已更新",
    );
  }

  const belowThresholdSample = Math.max(1, draftConfig.minMinutesForCoins - 1);
  const completed25 = calculateFocusCoinsWithConfig(25, "completed", draftConfig);
  const aborted15 = calculateFocusCoinsWithConfig(15, "aborted", draftConfig);
  const belowSampleCoins = calculateFocusCoinsWithConfig(
    belowThresholdSample,
    "completed",
    draftConfig,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="专注与金币自定义设置" className="max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="focus-coins-per-min">每分钟专注增加金币（枚）</Label>
              <span className="text-xs tabular-nums text-muted">1 ~ 100 整数</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {COINS_PER_MIN_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCoinsPerMin(String(val))}
                  className={cn(
                    "h-8 rounded-lg border px-2.5 text-xs tabular-nums transition-colors",
                    Number(coinsPerMin) === val
                      ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                      : "border-line bg-surface-2/40 text-muted hover:text-ink",
                  )}
                >
                  {val} 枚/分
                </button>
              ))}
              <Input
                id="focus-coins-per-min"
                type="number"
                min={FOCUS_MIN_COINS_PER_MIN}
                max={FOCUS_MAX_COINS_PER_MIN}
                value={coinsPerMin}
                onChange={(e) => setCoinsPerMin(e.target.value)}
                className="h-8 w-20 text-center text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="focus-min-minutes">专注时长满多少分钟发放金币</Label>
              <span className="text-xs tabular-nums text-muted">1 ~ 480 分钟</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {THRESHOLD_MIN_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMinMinutes(String(val))}
                  className={cn(
                    "h-8 rounded-lg border px-2.5 text-xs tabular-nums transition-colors",
                    Number(minMinutes) === val
                      ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                      : "border-line bg-surface-2/40 text-muted hover:text-ink",
                  )}
                >
                  满 {val} 分钟
                </button>
              ))}
              <Input
                id="focus-min-minutes"
                type="number"
                min={FOCUS_MIN_THRESHOLD_MINUTES}
                max={FOCUS_MAX_THRESHOLD_MINUTES}
                value={minMinutes}
                onChange={(e) => setMinMinutes(e.target.value)}
                className="h-8 w-20 text-center text-xs tabular-nums"
              />
            </div>
            <p className="text-[11px] text-muted">
              单次专注达到或超过该时长后才计入金币奖励，未满该时长则本次发币为 0。
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="focus-aborted-ratio">倒计时中途结算折算比例</Label>
              <span className="font-semibold tabular-nums text-ink">{abortedRatio}%</span>
            </div>
            <input
              id="focus-aborted-ratio"
              type="range"
              min={FOCUS_MIN_ABORTED_RATIO}
              max={FOCUS_MAX_ABORTED_RATIO}
              step={5}
              value={abortedRatio}
              onChange={(e) => setAbortedRatio(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
            />
            <p className="text-[11px] text-muted">
              满时长前提下，设为 0% 表示中途退出不发币，50% 表示半价折算，100% 表示按实际时长全额发币。
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-ink">
              <Coins className="size-3.5 text-[var(--apple-orange)]" />
              <span>试算预览（新规则仅影响之后新记录的专注）</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
              <div className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
                <p className="text-muted">完成 25 分钟</p>
                <p className="mt-0.5 font-semibold text-[var(--primitive-success)]">
                  +{completed25} 金币
                </p>
              </div>
              <div className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
                <p className="text-muted">中途 15 分钟</p>
                <p className="mt-0.5 font-semibold text-ink">+{aborted15} 金币</p>
              </div>
              <div className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
                <p className="text-muted">
                  {draftConfig.minMinutesForCoins <= 1
                    ? "满 1 分钟"
                    : `未满 ${draftConfig.minMinutesForCoins} 分钟`}
                </p>
                <p className="mt-0.5 font-semibold text-muted">
                  +{draftConfig.minMinutesForCoins <= 1 ? draftConfig.coinsPerMinute : belowSampleCoins} 金币
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => void save(DEFAULT_FOCUS_COIN_CONFIG, "已恢复默认专注金币规则")}
            >
              <RotateCcw className="size-3.5" />
              恢复默认
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                取消
              </Button>
              <Button type="submit" size="sm" variant="accent" loading={saving}>
                保存设置
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
