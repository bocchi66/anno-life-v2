"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Clock,
  Coins,
  Edit3,
  FolderKanban,
  Gift,
  History,
  ListTodo,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  ShoppingBag,
  Square,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { FocusSessionStatus } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_FOCUS_IMMERSIVE_PREFS,
  FOCUS_MAX_CUSTOM_WALLPAPERS,
  PRESET_WALLPAPERS,
  type FocusImmersiveState,
} from "@/lib/focus-immersive";
import { cn, formatDate } from "@/lib/utils";
import { FocusImmersiveOverlay } from "./focus-immersive-overlay";
import { FocusSettingsDialog } from "./focus-settings-dialog";
import {
  COIN_SOURCE_META,
  DEFAULT_FOCUS_COIN_CONFIG,
  POMODORO_PRESETS,
  calculateFocusCoinsPreview,
  type CoinLedgerItem,
  type FocusCoinConfig,
  type FocusSessionItem,
  type FocusSummaryData,
  type ProjectOption,
  type ShopRewardItem,
  type TaskOption,
} from "./types";

type TimerMode = "countdown" | "stopwatch";
type TimerState = "idle" | "running" | "paused";

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function playCompletionBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // ignore Web Audio failure
  }
}

export function FocusWorkspace({
  todayYmd,
  initialSessions,
  initialRewards,
  initialLedger,
  initialSummary,
  initialConfig = DEFAULT_FOCUS_COIN_CONFIG,
  initialImmersive,
  tasks,
  projects,
}: {
  todayYmd: string;
  initialSessions: FocusSessionItem[];
  initialRewards: ShopRewardItem[];
  initialLedger: CoinLedgerItem[];
  initialSummary: FocusSummaryData;
  initialConfig?: FocusCoinConfig;
  initialImmersive?: FocusImmersiveState;
  tasks: TaskOption[];
  projects: ProjectOption[];
}) {
  const { openContextMenu } = useContextMenu();
  const [sessions, setSessions] = useState<FocusSessionItem[]>(initialSessions);
  const [rewards, setRewards] = useState<ShopRewardItem[]>(initialRewards);
  const [ledger, setLedger] = useState<CoinLedgerItem[]>(initialLedger);
  const [summary, setSummary] = useState<FocusSummaryData>(initialSummary);
  const [focusConfig, setFocusConfig] = useState<FocusCoinConfig>(initialConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [immersiveOpen, setImmersiveOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"shop" | "sessions" | "ledger">("shop");

  const resolvedInitialImmersive = useMemo<FocusImmersiveState>(
    () =>
      initialImmersive ?? {
        prefs: DEFAULT_FOCUS_IMMERSIVE_PREFS,
        wallpapers: [...PRESET_WALLPAPERS],
        customWallpaperCount: 0,
        maxCustomWallpapers: FOCUS_MAX_CUSTOM_WALLPAPERS,
        presets: [],
        history: [],
        tikhubConfigured: false,
        bilibiliCookieConfigured: false,
      },
    [initialImmersive],
  );

  // Pomodoro / Stopwatch Timer State
  const [mode, setMode] = useState<TimerMode>("countdown");
  const [plannedMin, setPlannedMin] = useState<number>(25);
  const [customMinInput, setCustomMinInput] = useState<string>("25");
  const [focusTitle, setFocusTitle] = useState<string>("深度专注");
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [timerState, setTimerState] = useState<TimerState>("idle");
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [submittingSession, setSubmittingSession] = useState<boolean>(false);

  const sessionStartIsoRef = useRef<string | null>(null);
  const segmentStartMsRef = useRef<number | null>(null);
  const baseElapsedSecRef = useRef<number>(0);
  const autoCompletingRef = useRef<boolean>(false);

  // Backfill Focus Dialog
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [bfTitle, setBfTitle] = useState("专注番茄");
  const [bfDurationMin, setBfDurationMin] = useState("25");
  const [bfStatus, setBfStatus] = useState<FocusSessionStatus>("completed");
  const [bfTaskId, setBfTaskId] = useState("");
  const [bfProjectId, setBfProjectId] = useState("");
  const [bfNote, setBfNote] = useState("");
  const [savingBackfill, setSavingBackfill] = useState(false);

  // Shop Reward Dialog
  const [showArchivedRewards, setShowArchivedRewards] = useState(false);
  const [rewardDialogOpen, setRewardDialogOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<ShopRewardItem | null>(null);
  const [rwTitle, setRwTitle] = useState("");
  const [rwDesc, setRwDesc] = useState("");
  const [rwCost, setRwCost] = useState("50");
  const [rwStock, setRwStock] = useState("");
  const [savingReward, setSavingReward] = useState(false);
  const [redeemingReward, setRedeemingReward] = useState<ShopRewardItem | null>(null);
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [deletingReward, setDeletingReward] = useState<ShopRewardItem | null>(null);
  const [deleteRewardBusy, setDeleteRewardBusy] = useState(false);

  // Adjust Coins Dialog
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjDirection, setAdjDirection] = useState<"add" | "sub">("add");
  const [adjAmount, setAdjAmount] = useState("20");
  const [adjReason, setAdjReason] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  const refreshAll = useCallback(async () => {
    const [focusRes, rewardsRes, ledgerRes] = await Promise.all([
      apiFetch<{ sessions: FocusSessionItem[]; summary: FocusSummaryData }>(
        "/api/focus/sessions?limit=50",
      ),
      apiFetch<ShopRewardItem[]>("/api/shop/rewards?includeArchived=1"),
      apiFetch<{ balance: number; ledger: CoinLedgerItem[] }>("/api/coins/ledger?limit=60"),
    ]);
    setSessions(focusRes.sessions);
    setSummary(focusRes.summary);
    setRewards(rewardsRes);
    setLedger(ledgerRes.ledger);
  }, []);

  const persistSession = useCallback(
    async (params: {
      durationMin: number;
      status: FocusSessionStatus;
      startedAt: string;
      endedAt: string;
    }) => {
      setSubmittingSession(true);
      try {
        const res = await apiFetch<{
          session: FocusSessionItem;
          coinsEarned: number;
          coinBalance: number;
        }>("/api/focus/sessions", {
          method: "POST",
          ...jsonBody({
            title: focusTitle.trim() || "专注番茄",
            taskId: selectedTaskId || null,
            projectId: selectedProjectId || null,
            plannedMin,
            durationMin: Math.max(1, params.durationMin),
            status: params.status,
            startedAt: params.startedAt,
            endedAt: params.endedAt,
          }),
        });
        toast.success(
          res.coinsEarned > 0
            ? `专注已记录！获得 +${res.coinsEarned} 金币（当前余额 ${res.coinBalance}）`
            : `专注已记录（未满 ${focusConfig.minMinutesForCoins} 分钟或折算为 0，未发放金币）`,
        );
        await refreshAll();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "记录专注失败");
      } finally {
        setSubmittingSession(false);
      }
    },
    [
      focusConfig.minMinutesForCoins,
      focusTitle,
      plannedMin,
      refreshAll,
      selectedProjectId,
      selectedTaskId,
    ],
  );

  const resetTimer = useCallback(() => {
    setTimerState("idle");
    setElapsedSec(0);
    baseElapsedSecRef.current = 0;
    segmentStartMsRef.current = null;
    sessionStartIsoRef.current = null;
    autoCompletingRef.current = false;
  }, []);

  useEffect(() => {
    if (timerState !== "running") return;

    const tick = () => {
      if (segmentStartMsRef.current === null) return;
      const nowMs = Date.now();
      const totalElapsed =
        baseElapsedSecRef.current + Math.floor((nowMs - segmentStartMsRef.current) / 1000);
      setElapsedSec(totalElapsed);

      if (mode === "countdown" && totalElapsed >= plannedMin * 60 && !autoCompletingRef.current) {
        autoCompletingRef.current = true;
        const startedAt =
          sessionStartIsoRef.current ??
          new Date(nowMs - plannedMin * 60 * 1000).toISOString();
        const endedAt = new Date(nowMs).toISOString();
        playCompletionBeep();
        resetTimer();
        void persistSession({
          durationMin: plannedMin,
          status: "completed",
          startedAt,
          endedAt,
        });
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [mode, persistSession, plannedMin, resetTimer, timerState]);

  function startTimer() {
    const now = Date.now();
    if (timerState === "idle") {
      baseElapsedSecRef.current = 0;
      sessionStartIsoRef.current = new Date(now).toISOString();
      setElapsedSec(0);
    }
    autoCompletingRef.current = false;
    segmentStartMsRef.current = now;
    setTimerState("running");
  }

  function pauseTimer() {
    if (timerState !== "running" || segmentStartMsRef.current === null) return;
    const total =
      baseElapsedSecRef.current + Math.floor((Date.now() - segmentStartMsRef.current) / 1000);
    baseElapsedSecRef.current = total;
    segmentStartMsRef.current = null;
    setElapsedSec(total);
    setTimerState("paused");
  }

  async function settleNow() {
    const currentSec =
      timerState === "running" && segmentStartMsRef.current !== null
        ? baseElapsedSecRef.current +
          Math.floor((Date.now() - segmentStartMsRef.current) / 1000)
        : elapsedSec;
    const minutes = Math.round(currentSec / 60);
    if (minutes < 1) {
      toast.error("专注不足 1 分钟，无法记入有效时长；可直接重置放弃。");
      return;
    }
    const status: FocusSessionStatus =
      mode === "stopwatch" || minutes >= plannedMin ? "completed" : "aborted";
    const now = Date.now();
    const startedAt =
      sessionStartIsoRef.current ?? new Date(now - currentSec * 1000).toISOString();
    const endedAt = new Date(now).toISOString();
    resetTimer();
    await persistSession({
      durationMin: minutes,
      status,
      startedAt,
      endedAt,
    });
  }

  function applyPresetMinutes(mins: number) {
    if (timerState !== "idle") return;
    setPlannedMin(mins);
    setCustomMinInput(String(mins));
  }

  function handleCustomMinutesChange(raw: string) {
    setCustomMinInput(raw);
    const parsed = Math.round(Number(raw));
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 480 && timerState === "idle") {
      setPlannedMin(parsed);
    }
  }

  const targetSec = plannedMin * 60;
  const displaySeconds =
    mode === "countdown" ? Math.max(0, targetSec - elapsedSec) : elapsedSec;
  const progressPct =
    mode === "countdown"
      ? Math.min(100, Math.round((elapsedSec / Math.max(1, targetSec)) * 100))
      : Math.min(100, Math.round(((elapsedSec % 3600) / 3600) * 100));

  const projectedCoins = useMemo(() => {
    if (mode === "countdown") {
      return calculateFocusCoinsPreview(plannedMin, "completed", focusConfig);
    }
    const mins = Math.floor(elapsedSec / 60);
    return calculateFocusCoinsPreview(mins, "completed", focusConfig);
  }, [elapsedSec, focusConfig, mode, plannedMin]);

  const backfillProjectedCoins = useMemo(() => {
    const dur = Math.round(Number(bfDurationMin) || 0);
    return calculateFocusCoinsPreview(dur, bfStatus, focusConfig);
  }, [bfDurationMin, bfStatus, focusConfig]);

  async function submitBackfill(event: React.FormEvent) {
    event.preventDefault();
    const dur = Math.round(Number(bfDurationMin));
    if (!Number.isFinite(dur) || dur < 1 || dur > 480) {
      toast.error("请输入 1~480 分钟的有效时长");
      return;
    }
    const endDate = new Date(`${todayYmd}T18:00:00+08:00`);
    const safeEnd = Number.isNaN(endDate.getTime()) ? new Date() : endDate;
    const startDate = new Date(safeEnd.getTime() - dur * 60 * 1000);

    setSavingBackfill(true);
    try {
      const res = await apiFetch<{ coinsEarned: number; coinBalance: number }>(
        "/api/focus/sessions",
        {
          method: "POST",
          ...jsonBody({
            title: bfTitle.trim() || "专注番茄",
            taskId: bfTaskId || null,
            projectId: bfProjectId || null,
            plannedMin: dur,
            durationMin: dur,
            status: bfStatus,
            startedAt: startDate.toISOString(),
            endedAt: safeEnd.toISOString(),
            note: bfNote.trim() || null,
          }),
        },
      );
      toast.success(
        res.coinsEarned > 0
          ? `已补录专注，获得 +${res.coinsEarned} 金币（余额 ${res.coinBalance}）`
          : "已补录专注记录",
      );
      setBackfillOpen(false);
      setBfNote("");
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "补录失败");
    } finally {
      setSavingBackfill(false);
    }
  }

  function openNewReward() {
    setEditingReward(null);
    setRwTitle("");
    setRwDesc("");
    setRwCost("50");
    setRwStock("");
    setRewardDialogOpen(true);
  }

  function openEditReward(rw: ShopRewardItem) {
    setEditingReward(rw);
    setRwTitle(rw.title);
    setRwDesc(rw.description ?? "");
    setRwCost(String(rw.costCoins));
    setRwStock(rw.stock !== null ? String(rw.stock) : "");
    setRewardDialogOpen(true);
  }

  async function submitReward(event: React.FormEvent) {
    event.preventDefault();
    if (!rwTitle.trim()) {
      toast.error("请输入奖励名称");
      return;
    }
    const cost = Math.round(Number(rwCost));
    if (!Number.isFinite(cost) || cost < 1) {
      toast.error("所需金币至少为 1");
      return;
    }
    const stock = rwStock.trim() ? Math.max(0, Math.round(Number(rwStock))) : null;

    setSavingReward(true);
    try {
      const payload = {
        title: rwTitle.trim(),
        description: rwDesc.trim() || null,
        costCoins: cost,
        stock,
      };
      if (editingReward) {
        await apiFetch(`/api/shop/rewards/${editingReward.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        toast.success("奖励商品已更新");
      } else {
        await apiFetch("/api/shop/rewards", {
          method: "POST",
          ...jsonBody(payload),
        });
        toast.success("已上架新奖励");
      }
      setRewardDialogOpen(false);
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存奖励失败");
    } finally {
      setSavingReward(false);
    }
  }

  async function toggleArchiveReward(rw: ShopRewardItem) {
    try {
      await apiFetch(`/api/shop/rewards/${rw.id}`, {
        method: "PATCH",
        ...jsonBody({ archived: !rw.archived }),
      });
      toast.success(rw.archived ? "已重新上架" : "已下架奖励");
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    }
  }

  async function confirmRedeem() {
    if (!redeemingReward) return;
    setRedeemBusy(true);
    try {
      const res = await apiFetch<{
        reward: ShopRewardItem;
        coinBalance: number;
      }>(`/api/shop/rewards/${redeemingReward.id}/redeem`, { method: "POST" });
      toast.success(
        `兑换成功：「${res.reward.title}」，剩余 ${res.coinBalance} 金币！`,
      );
      setRedeemingReward(null);
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "兑换失败");
    } finally {
      setRedeemBusy(false);
    }
  }

  async function confirmDeleteReward() {
    if (!deletingReward) return;
    setDeleteRewardBusy(true);
    try {
      await apiFetch(`/api/shop/rewards/${deletingReward.id}`, { method: "DELETE" });
      setDeletingReward(null);
      toast.success("奖励已删除");
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteRewardBusy(false);
    }
  }

  async function submitAdjust(event: React.FormEvent) {
    event.preventDefault();
    const abs = Math.round(Number(adjAmount));
    if (!Number.isFinite(abs) || abs < 1) {
      toast.error("请输入大于 0 的金币数额");
      return;
    }
    if (!adjReason.trim()) {
      toast.error("请填写调整原因");
      return;
    }
    const delta = adjDirection === "add" ? abs : -abs;
    setSavingAdjust(true);
    try {
      const res = await apiFetch<{ coinBalance: number }>("/api/coins/ledger", {
        method: "POST",
        ...jsonBody({ delta, reason: adjReason.trim() }),
      });
      toast.success(`金币账本已更新，当前余额 ${res.coinBalance}`);
      setAdjustOpen(false);
      setAdjReason("");
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "调整金币失败");
    } finally {
      setSavingAdjust(false);
    }
  }

  const visibleRewards = useMemo(
    () => (showArchivedRewards ? rewards : rewards.filter((r) => !r.archived)),
    [rewards, showArchivedRewards],
  );

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">
            专注与金币商店
          </h1>
          <p className="mt-2 text-sm text-muted">
            启动番茄钟或自由专注并关联待办/项目，专注满 {focusConfig.minMinutesForCoins} 分钟起每分钟自动奖励{" "}
            {focusConfig.coinsPerMinute} 金币，随时在商店兑换自我犒劳。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2">
            <Coins className="size-4 text-[var(--apple-orange)]" />
            <span className="text-xs text-muted">可用金币</span>
            <span className="font-mono text-base font-semibold tabular-nums text-ink">
              {summary.coinBalance}
            </span>
          </div>
          <Button type="button" variant="accent" onClick={() => setImmersiveOpen(true)}>
            <Maximize2 className="size-4" />
            沉浸专注
          </Button>
          <Button type="button" variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 className="size-4" />
            自定义设置
          </Button>
          <Button type="button" variant="outline" onClick={() => setAdjustOpen(true)}>
            <Coins className="size-4" />
            调整金币
          </Button>
          <Button type="button" variant="outline" onClick={() => setBackfillOpen(true)}>
            <Clock className="size-4" />
            补录专注
          </Button>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">金币余额</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--apple-orange)]">
            {summary.coinBalance}
            <span className="ml-1 text-xs font-normal text-muted">枚</span>
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            专注赚取 {summary.totalCoinsEarnedFromFocus} · 累计兑换支出 {summary.totalCoinsSpent}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">今日专注</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {summary.todayFocusMinutes}
            <span className="ml-1 text-xs font-normal text-muted">分钟</span>
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            今日共 {summary.todaySessionsCount} 次专注
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">近 7 天专注</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {summary.weekFocusMinutes}
            <span className="ml-1 text-xs font-normal text-muted">分钟</span>
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            约 {(summary.weekFocusMinutes / 60).toFixed(1)} 小时
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">历史累计</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">
            {summary.totalCompletedSessions} 个番茄
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            总时长 {summary.totalFocusMinutes} 分钟（{(summary.totalFocusMinutes / 60).toFixed(1)}h）
          </p>
        </div>
      </section>

      {/* Main Pomodoro / Stopwatch Workbench */}
      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Clock & Controls */}
          <div className="flex flex-col justify-between space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
                <button
                  type="button"
                  disabled={timerState !== "idle"}
                  onClick={() => setMode("countdown")}
                  className={cn(
                    "h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                    mode === "countdown"
                      ? "bg-surface-2 text-ink shadow-xs"
                      : "text-muted hover:text-ink",
                    timerState !== "idle" && "opacity-60",
                  )}
                >
                  番茄倒计时
                </button>
                <button
                  type="button"
                  disabled={timerState !== "idle"}
                  onClick={() => setMode("stopwatch")}
                  className={cn(
                    "h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                    mode === "stopwatch"
                      ? "bg-surface-2 text-ink shadow-xs"
                      : "text-muted hover:text-ink",
                    timerState !== "idle" && "opacity-60",
                  )}
                >
                  自由正计时
                </button>
              </div>

              {mode === "countdown" ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {POMODORO_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={timerState !== "idle"}
                      onClick={() => applyPresetMinutes(m)}
                      className={cn(
                        "h-8 rounded-lg border px-2.5 font-mono text-xs tabular-nums transition-colors",
                        plannedMin === m
                          ? "border-[var(--accent)] bg-[var(--primitive-accent-surface)] font-medium text-[var(--accent)]"
                          : "border-line bg-surface text-muted hover:text-ink",
                        timerState !== "idle" && "opacity-50",
                      )}
                    >
                      {m}m
                    </button>
                  ))}
                  <Input
                    type="number"
                    min="1"
                    max="480"
                    disabled={timerState !== "idle"}
                    value={customMinInput}
                    onChange={(e) => handleCustomMinutesChange(e.target.value)}
                    className="h-8 w-16 text-center font-mono text-xs"
                    aria-label="自定义分钟数"
                  />
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-line bg-surface p-6 text-center">
              <p className="text-xs font-medium text-muted">
                {timerState === "running"
                  ? "正在专注中 · 保持心流"
                  : timerState === "paused"
                    ? "计时已暂停"
                    : mode === "countdown"
                      ? `准备开始 ${plannedMin} 分钟番茄钟`
                      : "准备开始自由正计时"}
              </p>
              <p className="mt-2 font-mono text-5xl font-semibold tracking-tight tabular-nums text-ink sm:text-6xl">
                {formatClock(displaySeconds)}
              </p>
              <div className="mx-auto mt-4 max-w-md">
                <Progress value={progressPct} max={100} />
              </div>
              <p className="mt-3 text-xs text-muted tabular-nums">
                {mode === "countdown"
                  ? projectedCoins > 0
                    ? `完整完成将奖励 +${projectedCoins} 金币`
                    : `未满 ${focusConfig.minMinutesForCoins} 分钟发币门槛（完成将计 +0 金币）`
                  : projectedCoins > 0
                    ? `当前已计 ${Math.floor(elapsedSec / 60)} 分钟（结算预计 +${projectedCoins} 金币）`
                    : `当前已计 ${Math.floor(elapsedSec / 60)} 分钟（满 ${focusConfig.minMinutesForCoins} 分钟后开始发放金币）`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {timerState === "running" ? (
                <Button type="button" size="lg" variant="outline" onClick={pauseTimer}>
                  <Pause className="size-4" />
                  暂停
                </Button>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  onClick={startTimer}
                  disabled={submittingSession}
                >
                  <Play className="size-4" />
                  {timerState === "paused" ? "继续专注" : "开始专注"}
                </Button>
              )}

              {timerState !== "idle" ? (
                <>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    loading={submittingSession}
                    onClick={() => void settleNow()}
                  >
                    <CheckCircle2 className="size-4" />
                    提前结算
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="ghost"
                    onClick={resetTimer}
                    disabled={submittingSession}
                  >
                    <Square className="size-4" />
                    放弃重置
                  </Button>
                </>
              ) : null}
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={() => setImmersiveOpen(true)}
              >
                <Maximize2 className="size-4" />
                沉浸全屏
              </Button>
            </div>
          </div>

          {/* Right: Session Topic & M1/M2 Binding */}
          <div className="flex flex-col justify-center space-y-4 rounded-2xl border border-line/80 bg-surface p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Timer className="size-4 text-[var(--accent)]" />
              <h2 className="text-sm font-semibold text-ink">专注绑定上下文</h2>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="focus-topic">专注主题</Label>
              <Input
                id="focus-topic"
                value={focusTitle}
                onChange={(e) => setFocusTitle(e.target.value)}
                placeholder="例如：编写 M3-D 核心模块 / 阅读文献"
              />
            </div>

            <div className="space-y-1.5">
              <Label>关联待办任务（M1 可选）</Label>
              <Select
                value={selectedTaskId}
                onValueChange={(v) => setSelectedTaskId(v)}
                options={[
                  { value: "", label: "不关联待办" },
                  ...tasks.map((t) => ({ value: t.id, label: t.title })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>关联我的项目（M2 可选）</Label>
              <Select
                value={selectedProjectId}
                onValueChange={(v) => setSelectedProjectId(v)}
                options={[
                  { value: "", label: "不关联项目" },
                  ...projects.map((p) => ({ value: p.id, label: p.title })),
                ]}
              />
            </div>

            <div className="rounded-xl border border-line/70 bg-surface-2/40 p-3 text-xs leading-relaxed text-muted">
              <p>• 倒计时归零自动落库发币，并播放轻微提示音。</p>
              <p>
                • 当前规则：单次满 {focusConfig.minMinutesForCoins} 分钟发放金币，每分钟奖励{" "}
                {focusConfig.coinsPerMinute} 枚；倒计时中途结算按 {focusConfig.abortedCoinRatioPercent}% 折算。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Sub Tabs */}
      <Tabs
        variant="underline"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "shop" | "sessions" | "ledger")}
      >
        <TabsList>
          <TabsTrigger value="shop">金币商店 ({visibleRewards.length})</TabsTrigger>
          <TabsTrigger value="sessions">专注日志 ({sessions.length})</TabsTrigger>
          <TabsTrigger value="ledger">金币流水 ({ledger.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Coin Shop */}
        <TabsContent value="shop" className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowArchivedRewards((prev) => !prev)}
                className={cn(
                  "h-8 rounded-lg border px-3 text-xs transition-colors",
                  showArchivedRewards
                    ? "border-[var(--accent)] bg-[var(--primitive-accent-surface)] font-medium text-[var(--accent)]"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                {showArchivedRewards ? "显示全部（含已下架）" : "仅显示在售奖励"}
              </button>
            </div>

            <Button type="button" size="sm" onClick={openNewReward}>
              <Plus className="size-3.5" />
              上架新奖励
            </Button>
          </div>

          {visibleRewards.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag className="size-8" />}
              title="金币商店还没有奖励"
              description="设定一些让自己开心的微奖励（比如：喝一杯奶茶 30 金币、买一本新书 120 金币、放纵看两集番剧 40 金币）。"
              action={
                <Button type="button" onClick={openNewReward}>
                  <Plus className="size-4" />
                  上架第一个奖励
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleRewards.map((rw) => {
                const soldOut = rw.stock !== null && rw.stock <= 0;
                const insufficient = summary.coinBalance < rw.costCoins;
                const canRedeem = !rw.archived && !soldOut && !insufficient;
                return (
                  <article
                    key={rw.id}
                    onContextMenu={(e) => {
                      openContextMenu(e, {
                        title: rw.title,
                        subtitle: `${rw.costCoins} 金币`,
                        items: [
                          {
                            type: "item",
                            label: canRedeem
                              ? "立即兑换"
                              : soldOut
                                ? "已兑完（缺货）"
                                : rw.archived
                                  ? "已下架"
                                  : "金币不足",
                            icon: <Gift />,
                            disabled: !canRedeem,
                            onSelect: () => setRedeemingReward(rw),
                          },
                          {
                            type: "item",
                            label: "编辑奖励",
                            icon: <Edit3 />,
                            onSelect: () => openEditReward(rw),
                          },
                          {
                            type: "item",
                            label: rw.archived ? "重新上架" : "下架归档",
                            icon: rw.archived ? <RotateCcw /> : <Archive />,
                            onSelect: () => void toggleArchiveReward(rw),
                          },
                          { type: "separator" },
                          {
                            type: "item",
                            label: "删除奖励",
                            icon: <Trash2 />,
                            danger: true,
                            onSelect: () => setDeletingReward(rw),
                          },
                        ],
                      });
                    }}
                    className={cn(
                      "surface-card flex flex-col justify-between rounded-2xl p-4",
                      rw.archived && "opacity-65",
                    )}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--apple-orange)]">
                              <Coins className="size-3" />
                              {rw.costCoins}
                            </span>
                            {rw.archived ? (
                              <span className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
                                已下架
                              </span>
                            ) : null}
                            {rw.stock !== null ? (
                              <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted">
                                库存 {rw.stock}
                              </span>
                            ) : (
                              <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                                不限次
                              </span>
                            )}
                          </div>
                          <h3 className="mt-2 truncate text-base font-semibold text-ink">
                            {rw.title}
                          </h3>
                        </div>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                          已兑 {rw.redeemedCount}
                        </span>
                      </div>

                      {rw.description ? (
                        <p className="mt-2 text-xs leading-relaxed text-muted">{rw.description}</p>
                      ) : null}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-3">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditReward(rw)}
                          aria-label={`编辑 ${rw.title}`}
                        >
                          <Edit3 className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void toggleArchiveReward(rw)}
                          aria-label={rw.archived ? "重新上架" : "下架"}
                        >
                          {rw.archived ? (
                            <RotateCcw className="size-3.5" />
                          ) : (
                            <Archive className="size-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-[var(--apple-red)] hover:text-[var(--apple-red)]"
                          onClick={() => setDeletingReward(rw)}
                          aria-label={`删除 ${rw.title}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={!canRedeem}
                        onClick={() => setRedeemingReward(rw)}
                      >
                        <Gift className="size-3.5" />
                        {rw.archived
                          ? "已下架"
                          : soldOut
                            ? "已售罄"
                            : insufficient
                              ? `还差 ${rw.costCoins - summary.coinBalance} 币`
                              : "立即兑换"}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Focus Sessions */}
        <TabsContent value="sessions" className="mt-5">
          {sessions.length === 0 ? (
            <EmptyState
              icon={<Timer className="size-8" />}
              title="还没有专注记录"
              description="开启上方番茄钟开始一段专注，完成后这里会自动记录你的投入时间与金币收益。"
            />
          ) : (
            <div className="surface-card divide-y divide-line/60 rounded-2xl p-2 sm:p-4">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-2 px-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{s.title}</span>
                      <span
                        className={cn(
                          "rounded-md border px-1.5 py-0.5 text-[11px]",
                          s.status === "completed"
                            ? "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]"
                            : "border-line bg-surface-2 text-muted",
                        )}
                      >
                        {s.status === "completed" ? "已完成" : "中途结算"}
                      </span>
                      {s.taskTitle ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                          <ListTodo className="size-3" />
                          {s.taskTitle}
                        </span>
                      ) : null}
                      {s.projectTitle ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                          <FolderKanban className="size-3" />
                          {s.projectTitle}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted tabular-nums">
                      {formatDate(s.startedAt)} · {new Date(s.startedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
                      {s.note ? ` · ${s.note}` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="text-ink">{s.durationMin} 分钟</span>
                    <span className="font-semibold text-[var(--apple-orange)]">
                      {s.coinsEarned > 0 ? `+${s.coinsEarned} 金币` : "0 金币"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Coin Ledger */}
        <TabsContent value="ledger" className="mt-5">
          {ledger.length === 0 ? (
            <EmptyState
              icon={<History className="size-8" />}
              title="金币账本为空"
              description="完成专注、在商店兑换奖励或手动调整金币后，所有收支变动都会记录在这里。"
            />
          ) : (
            <div className="surface-card divide-y divide-line/60 rounded-2xl p-2 sm:p-4">
              {ledger.map((item) => {
                const meta = COIN_SOURCE_META[item.sourceType] ?? COIN_SOURCE_META.manual;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-2 py-3 text-sm"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
                            meta.toneClass,
                          )}
                        >
                          {meta.label}
                        </span>
                        <span className="truncate text-ink">{item.reason}</span>
                      </div>
                      <p className="font-mono text-xs tabular-nums text-muted">
                        {formatDate(item.createdAt)}{" "}
                        {new Date(item.createdAt).toLocaleTimeString("zh-CN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "shrink-0 font-mono text-sm font-semibold tabular-nums",
                        item.delta >= 0 ? "text-[var(--primitive-success)]" : "text-[var(--apple-red)]",
                      )}
                    >
                      {item.delta >= 0 ? `+${item.delta}` : item.delta} 金币
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Backfill Focus Dialog */}
      <Dialog open={backfillOpen} onOpenChange={setBackfillOpen}>
        <DialogContent title="补录专注记录" className="max-w-md">
          <form onSubmit={submitBackfill} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bf-title">专注主题</Label>
              <Input
                id="bf-title"
                value={bfTitle}
                onChange={(e) => setBfTitle(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bf-duration">实际时长（分钟）</Label>
                <Input
                  id="bf-duration"
                  type="number"
                  min="1"
                  max="480"
                  value={bfDurationMin}
                  onChange={(e) => setBfDurationMin(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>完成状态</Label>
                <Select
                  value={bfStatus}
                  onValueChange={(v) => setBfStatus(v as FocusSessionStatus)}
                  options={[
                    { value: "completed", label: "完整完成 (100% 发币)" },
                    {
                      value: "aborted",
                      label: `中途结算 (${focusConfig.abortedCoinRatioPercent}% 折算)`,
                    },
                  ]}
                />
              </div>
            </div>
            <p className="rounded-lg border border-line bg-surface-2/40 px-3 py-2 text-xs text-muted tabular-nums">
              按当前规则预计发放：
              <strong className="ml-1 font-mono text-[var(--apple-orange)]">
                +{backfillProjectedCoins} 金币
              </strong>
              {backfillProjectedCoins === 0
                ? `（需满 ${focusConfig.minMinutesForCoins} 分钟且折算后大于 0）`
                : null}
            </p>
            <div className="space-y-1.5">
              <Label>关联待办（可选）</Label>
              <Select
                value={bfTaskId}
                onValueChange={(v) => setBfTaskId(v)}
                options={[
                  { value: "", label: "不关联待办" },
                  ...tasks.map((t) => ({ value: t.id, label: t.title })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>关联项目（可选）</Label>
              <Select
                value={bfProjectId}
                onValueChange={(v) => setBfProjectId(v)}
                options={[
                  { value: "", label: "不关联项目" },
                  ...projects.map((p) => ({ value: p.id, label: p.title })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bf-note">备注（可选）</Label>
              <Input
                id="bf-note"
                value={bfNote}
                onChange={(e) => setBfNote(e.target.value)}
                placeholder="心流产出小结"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setBackfillOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={savingBackfill}>
                {savingBackfill ? "提交中…" : "确认补录"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reward Create / Edit Dialog */}
      <FocusSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        config={focusConfig}
        onSaved={setFocusConfig}
      />
      <FocusImmersiveOverlay
        open={immersiveOpen}
        onClose={() => setImmersiveOpen(false)}
        initialState={resolvedInitialImmersive}
        mode={mode}
        onModeChange={(nextMode) => {
          if (timerState === "idle") setMode(nextMode);
        }}
        plannedMin={plannedMin}
        onSelectPresetMin={applyPresetMinutes}
        focusTitle={focusTitle}
        linkedLabel={
          tasks.find((t) => t.id === selectedTaskId)?.title ??
          projects.find((p) => p.id === selectedProjectId)?.title ??
          null
        }
        timerState={timerState}
        displaySeconds={displaySeconds}
        elapsedSec={elapsedSec}
        progressPct={progressPct}
        projectedCoins={projectedCoins}
        minMinutesForCoins={focusConfig.minMinutesForCoins}
        submittingSession={submittingSession}
        onStart={startTimer}
        onPause={pauseTimer}
        onSettle={() => void settleNow()}
        onReset={resetTimer}
      />
      <Dialog open={rewardDialogOpen} onOpenChange={setRewardDialogOpen}>
        <DialogContent
          title={editingReward ? "编辑奖励" : "上架新奖励"}
          description="设置自己喜欢的激励奖励与所需金币门槛。"
          className="max-w-md"
        >
          <form onSubmit={submitReward} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rw-title">奖励名称</Label>
              <Input
                id="rw-title"
                value={rwTitle}
                onChange={(e) => setRwTitle(e.target.value)}
                placeholder="例如：精品咖啡一杯 / 买一款独立游戏"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rw-cost">所需金币</Label>
                <Input
                  id="rw-cost"
                  type="number"
                  min="1"
                  max="1000000"
                  value={rwCost}
                  onChange={(e) => setRwCost(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rw-stock">库存（留空为不限）</Label>
                <Input
                  id="rw-stock"
                  type="number"
                  min="0"
                  max="100000"
                  value={rwStock}
                  onChange={(e) => setRwStock(e.target.value)}
                  placeholder="不限"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rw-desc">说明（可选）</Label>
              <Input
                id="rw-desc"
                value={rwDesc}
                onChange={(e) => setRwDesc(e.target.value)}
                placeholder="兑换规则或心愿细节"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setRewardDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={savingReward}>
                {savingReward ? "保存中…" : editingReward ? "保存修改" : "上架奖励"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjust Coins Dialog */}
      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent
          title="手动调整金币"
          description="用于录入初始金币、完成额外里程碑奖励或手工核销。"
          className="max-w-md"
        >
          <form onSubmit={submitAdjust} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>变更方向</Label>
                <Select
                  value={adjDirection}
                  onValueChange={(v) => setAdjDirection(v as "add" | "sub")}
                  options={[
                    { value: "add", label: "发放 (+)" },
                    { value: "sub", label: "扣除 (-)" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adj-amount">金币数量</Label>
                <Input
                  id="adj-amount"
                  type="number"
                  min="1"
                  max="1000000"
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adj-reason">变更原因</Label>
              <Input
                id="adj-reason"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="例如：本周习惯全勤额外激励"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={savingAdjust}>
                {savingAdjust ? "提交中…" : "确认调整"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(redeemingReward)}
        onOpenChange={(open) => !open && setRedeemingReward(null)}
        title="确认兑换奖励？"
        description={
          redeemingReward
            ? `将消耗 ${redeemingReward.costCoins} 金币兑换「${redeemingReward.title}」。当前余额 ${summary.coinBalance} 金币。`
            : undefined
        }
        confirmLabel="确认兑换"
        loading={redeemBusy}
        onConfirm={() => void confirmRedeem()}
      />

      <ConfirmDialog
        open={Boolean(deletingReward)}
        onOpenChange={(open) => !open && setDeletingReward(null)}
        title="确认删除奖励？"
        description={
          deletingReward
            ? `将永久删除「${deletingReward.title}」（已发生的金币兑换流水不会被删除）。`
            : undefined
        }
        confirmLabel="删除"
        loading={deleteRewardBusy}
        onConfirm={() => void confirmDeleteReward()}
      />
    </div>
  );
}
