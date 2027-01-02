"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Coins,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Move,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_FOCUS_IMMERSIVE_PREFS,
  FOCUS_MAX_CUSTOM_WALLPAPERS,
  QUALITY_PREF_OPTIONS,
  VIDEO_FIT_MODE_OPTIONS,
  VIDEO_PLATFORM_META,
  WIDGET_GRID_PRESETS,
  computeAudioSyncTarget,
  formatDurationCompact,
  isAutoplayNotAllowedError,
  normalizeFocusImmersivePrefs,
  resolveEffectiveVideoFit,
  resolveUnmuteVolume,
  type FocusImmersivePrefs,
  type FocusImmersiveState,
  type FocusVideoItem,
  type FocusVideoPlayback,
  type FocusVideoQualityOption,
  type FocusVideoQualityPref,
  type FocusWallpaperItem,
} from "@/lib/focus-immersive";
import { cn } from "@/lib/utils";
import { POMODORO_PRESETS } from "./types";
import {
  YouTubeBackgroundPlayer,
  type YouTubeBackgroundHandle,
} from "./youtube-background-player";

type TimerMode = "countdown" | "stopwatch";
type TimerState = "idle" | "running" | "paused";
type DrawerTab = "wallpaper" | "video" | "visual";

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export interface FocusImmersiveOverlayProps {
  open: boolean;
  onClose: () => void;
  initialState: FocusImmersiveState;
  mode: TimerMode;
  onModeChange: (mode: TimerMode) => void;
  plannedMin: number;
  onSelectPresetMin: (mins: number) => void;
  focusTitle: string;
  linkedLabel: string | null;
  timerState: TimerState;
  displaySeconds: number;
  elapsedSec: number;
  progressPct: number;
  projectedCoins: number;
  minMinutesForCoins: number;
  submittingSession: boolean;
  onStart: () => void;
  onPause: () => void;
  onSettle: () => void;
  onReset: () => void;
}

export function FocusImmersiveOverlay({
  open,
  onClose,
  initialState,
  mode,
  onModeChange,
  plannedMin,
  onSelectPresetMin,
  focusTitle,
  linkedLabel,
  timerState,
  displaySeconds,
  elapsedSec,
  progressPct,
  projectedCoins,
  minMinutesForCoins,
  submittingSession,
  onStart,
  onPause,
  onSettle,
  onReset,
}: FocusImmersiveOverlayProps) {
  const [mounted, setMounted] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YouTubeBackgroundHandle | null>(null);
  const pendingSeekTimeRef = useRef<number>(0);

  const [prefs, setPrefs] = useState<FocusImmersivePrefs>(initialState.prefs);
  const lastNonZeroVolumeRef = useRef<number>(
    initialState.prefs.volume > 0 ? initialState.prefs.volume : DEFAULT_FOCUS_IMMERSIVE_PREFS.volume,
  );
  if (prefs.volume > 0) {
    lastNonZeroVolumeRef.current = prefs.volume;
  }
  const [wallpapers, setWallpapers] = useState<FocusWallpaperItem[]>(initialState.wallpapers);
  const [presets, setPresets] = useState<FocusVideoItem[]>(initialState.presets);
  const [history, setHistory] = useState<FocusVideoItem[]>(initialState.history);
  const [tikhubConfigured, setTikhubConfigured] = useState<boolean>(
    initialState.tikhubConfigured,
  );
  const [bilibiliCookieConfigured, setBilibiliCookieConfigured] = useState<boolean>(
    initialState.bilibiliCookieConfigured,
  );

  // Drawer, quality menu & HUD visibility
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("wallpaper");
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [hoveringControls, setHoveringControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const hideHudTimerRef = useRef<number | null>(null);

  // Widget drag state
  const [isDraggingWidget, setIsDraggingWidget] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);

  // Wallpaper upload & delete state
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [deletingWpId, setDeletingWpId] = useState<string | null>(null);

  // Video parse & playback state
  const [videoInput, setVideoInput] = useState("");
  const [parsingVideo, setParsingVideo] = useState(false);
  const [loadingVideoId, setLoadingVideoId] = useState<string | null>(null);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [activePlayback, setActivePlayback] = useState<FocusVideoPlayback | null>(null);
  const [fallbackToProxy, setFallbackToProxy] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [seekingTime, setSeekingTime] = useState<number | null>(null);
  const isSeekingRef = useRef(false);
  isSeekingRef.current = seekingTime !== null;
  const isRangeDraggingRef = useRef(false);
  const [mediaSize, setMediaSize] = useState<{ width: number; height: number } | null>(null);
  const [ytQualityKey, setYtQualityKey] = useState<string | null>(null);
  const [ytQualityLabel, setYtQualityLabel] = useState<string | null>(null);
  const [ytAvailableQualities, setYtAvailableQualities] = useState<FocusVideoQualityOption[]>([]);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });

  const savePrefsTimerRef = useRef<number | null>(null);
  const autoResumedVideoIdRef = useRef<string | null>(null);
  const autoRefreshedVideoKeyRef = useRef<string | null>(null);
  const autoRefreshedAudioKeyRef = useRef<string | null>(null);
  const audioPlayInFlightRef = useRef(false);
  const audioBlockedHintKeyRef = useRef<string | null>(null);

  const syncAudioTimeIfNeeded = useCallback(
    (a: HTMLAudioElement, v: HTMLVideoElement, thresholdSec = 0.75) => {
      if (a.seeking || a.readyState < 1) return;
      const target = computeAudioSyncTarget(v.currentTime, a.currentTime, a.duration, thresholdSec);
      if (target !== null) {
        a.currentTime = target;
      }
    },
    [],
  );

  const attemptAudioPlay = useCallback(
    (a: HTMLAudioElement) => {
      if (audioPlayInFlightRef.current) return;
      audioPlayInFlightRef.current = true;
      void a
        .play()
        .then(() => {
          setAudioBlocked(false);
        })
        .catch((err) => {
          if (isAutoplayNotAllowedError(err)) {
            setAudioBlocked(true);
            const hintKey = activePlayback?.id ?? "default";
            if (audioBlockedHintKeyRef.current !== hintKey) {
              audioBlockedHintKeyRef.current = hintKey;
              toast.info("浏览器限制了自动发声，请点击底部音量按钮开启原声");
            }
          }
        })
        .finally(() => {
          audioPlayInFlightRef.current = false;
        });
    },
    [activePlayback?.id],
  );

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Lock body scroll & track browser fullscreen + viewport size
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const updateViewport = () => {
      setViewportSize({
        width: window.innerWidth || 1280,
        height: window.innerHeight || 720,
      });
    };
    updateViewport();

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      updateViewport();
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("resize", updateViewport);

    void apiFetch<FocusImmersiveState>("/api/focus/immersive")
      .then((fresh) => {
        setPrefs(fresh.prefs);
        setWallpapers(fresh.wallpapers);
        setPresets(fresh.presets);
        setHistory(fresh.history);
        setTikhubConfigured(fresh.tikhubConfigured);
        setBilibiliCookieConfigured(fresh.bilibiliCookieConfigured);
      })
      .catch(() => {
        // Keep initial SSR state silently
      });

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("resize", updateViewport);
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [open]);

  const schedulePersistPrefs = useCallback((next: FocusImmersivePrefs) => {
    if (savePrefsTimerRef.current !== null) {
      window.clearTimeout(savePrefsTimerRef.current);
    }
    savePrefsTimerRef.current = window.setTimeout(() => {
      void apiFetch<FocusImmersivePrefs>("/api/focus/immersive", {
        method: "PUT",
        ...jsonBody(next),
      }).catch((err) => {
        toast.error(err instanceof Error ? err.message : "保存沉浸设置失败");
      });
    }, 350);
  }, []);

  const updatePrefs = useCallback(
    (updater: (prev: FocusImmersivePrefs) => FocusImmersivePrefs) => {
      setPrefs((prev) => {
        const next = normalizeFocusImmersivePrefs(updater(prev));
        schedulePersistPrefs(next);
        return next;
      });
    },
    [schedulePersistPrefs],
  );

  // Auto-hide HUD after 3.5s inactivity during focus
  const pokeHud = useCallback(() => {
    setHudVisible(true);
    if (hideHudTimerRef.current !== null) {
      window.clearTimeout(hideHudTimerRef.current);
    }
    if (
      !drawerOpen &&
      !qualityMenuOpen &&
      !hoveringControls &&
      !loadingVideoId &&
      !isDraggingWidget &&
      seekingTime === null
    ) {
      hideHudTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 3500);
    }
  }, [drawerOpen, hoveringControls, isDraggingWidget, loadingVideoId, qualityMenuOpen, seekingTime]);

  useEffect(() => {
    if (!open) return;
    if (
      drawerOpen ||
      qualityMenuOpen ||
      hoveringControls ||
      loadingVideoId ||
      isDraggingWidget ||
      seekingTime !== null ||
      timerState === "idle"
    ) {
      setHudVisible(true);
      if (hideHudTimerRef.current !== null) {
        window.clearTimeout(hideHudTimerRef.current);
      }
      return;
    }
    hideHudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 3500);
    return () => {
      if (hideHudTimerRef.current !== null) {
        window.clearTimeout(hideHudTimerRef.current);
      }
    };
  }, [
    drawerOpen,
    hoveringControls,
    isDraggingWidget,
    loadingVideoId,
    open,
    qualityMenuOpen,
    seekingTime,
    timerState,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      pokeHud();
      if (event.key === "Escape") {
        if (document.fullscreenElement) return;
        if (qualityMenuOpen) {
          setQualityMenuOpen(false);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, onClose, open, pokeHud, qualityMenuOpen]);

  const mergeUpdatedVideoItem = useCallback((updated: FocusVideoItem) => {
    if (updated.isPreset) {
      setPresets((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    } else {
      setHistory((prev) => {
        const filtered = prev.filter((v) => v.id !== updated.id);
        return [updated, ...filtered];
      });
    }
  }, []);

  const playVideoItem = useCallback(
    async (
      itemId: string,
      options: { forceRefresh?: boolean; quality?: string; preserveTime?: boolean } = {},
    ) => {
      setLoadingVideoId(itemId);
      setFallbackToProxy(false);
      setVideoReady(false);
      setAudioBlocked(false);
      setVideoPaused(false);
      setSeekingTime(null);
      setYtQualityKey(null);
      setYtQualityLabel(null);
      setYtAvailableQualities([]);
      if (options.forceRefresh) {
        autoRefreshedVideoKeyRef.current = `${itemId}:${options.quality ?? ""}`;
      } else if (
        autoRefreshedVideoKeyRef.current &&
        !autoRefreshedVideoKeyRef.current.startsWith(`${itemId}:`)
      ) {
        autoRefreshedVideoKeyRef.current = null;
      }
      if (!options.forceRefresh && autoRefreshedAudioKeyRef.current && !autoRefreshedAudioKeyRef.current.startsWith(`${itemId}:`)) {
        autoRefreshedAudioKeyRef.current = null;
      }
      if (audioBlockedHintKeyRef.current && audioBlockedHintKeyRef.current !== itemId) {
        audioBlockedHintKeyRef.current = null;
      }
      const keepTime = options.preserveTime && videoRef.current ? videoRef.current.currentTime : 0;
      pendingSeekTimeRef.current = keepTime;
      if (!options.preserveTime) {
        setVideoCurrentTime(0);
        setVideoDuration(0);
        setMediaSize(null);
      }

      try {
        const res = await apiFetch<{ video: FocusVideoItem; playback: FocusVideoPlayback }>(
          `/api/focus/videos/${itemId}/play`,
          {
            method: "POST",
            ...jsonBody({
              forceRefresh: Boolean(options.forceRefresh),
              ...(options.quality ? { quality: options.quality } : {}),
            }),
          },
        );
        mergeUpdatedVideoItem(res.video);
        setActivePlayback(res.playback);
        if (res.playback.platform === "youtube") {
          setMediaSize(
            res.playback.isPortraitHint ? { width: 9, height: 16 } : { width: 16, height: 9 },
          );
          if (res.video.durationSec) {
            setVideoDuration(res.video.durationSec);
          }
        }
        updatePrefs((prev) => ({
          ...prev,
          backgroundType: "video",
          backgroundId: res.video.id,
        }));
        if (options.forceRefresh) {
          toast.success(`已刷新视频流：${res.video.title}`);
        } else if (options.quality && res.playback.streamQuality) {
          toast.success(`已切换画质为 ${res.playback.streamQuality}`);
        }
      } catch (err) {
        pendingSeekTimeRef.current = 0;
        const message = err instanceof Error ? err.message : "加载视频背景失败";
        toast.error(message);
        if (message.includes("TikHub API Key")) {
          setTikhubConfigured(false);
          setDrawerOpen(true);
          setDrawerTab("video");
        }
      } finally {
        setLoadingVideoId(null);
      }
    },
    [mergeUpdatedVideoItem, updatePrefs],
  );

  // Resume saved video background automatically when opening immersive overlay
  useEffect(() => {
    if (!open) {
      autoResumedVideoIdRef.current = null;
      return;
    }
    if (prefs.backgroundType !== "video") return;
    if (activePlayback?.id === prefs.backgroundId) return;
    if (autoResumedVideoIdRef.current === prefs.backgroundId) return;

    const exists =
      presets.some((v) => v.id === prefs.backgroundId) ||
      history.some((v) => v.id === prefs.backgroundId);
    if (!exists) return;

    autoResumedVideoIdRef.current = prefs.backgroundId;
    void playVideoItem(prefs.backgroundId);
  }, [activePlayback?.id, history, open, playVideoItem, prefs.backgroundId, prefs.backgroundType, presets]);

  // Synchronize volume & muted across video, separate audio track, and YouTube IFrame player
  useEffect(() => {
    if (activePlayback?.platform === "youtube" && activePlayback.youtubeVideoId) {
      ytPlayerRef.current?.setVolume(prefs.volume, prefs.muted);
      return;
    }
    const vol = Math.max(0, Math.min(1, prefs.volume / 100));
    const audioEl = audioRef.current;
    const videoEl = videoRef.current;
    if (audioEl) {
      audioEl.volume = vol;
      audioEl.muted = prefs.muted;
      if (!prefs.muted && videoEl && !videoEl.paused && audioEl.paused) {
        syncAudioTimeIfNeeded(audioEl, videoEl, 0.75);
        attemptAudioPlay(audioEl);
      }
    } else if (videoEl) {
      videoEl.volume = vol;
      videoEl.muted = prefs.muted;
    }
  }, [prefs.muted, prefs.volume, activePlayback, attemptAudioPlay, syncAudioTimeIfNeeded]);

  const isYouTubePlayback = Boolean(
    activePlayback?.platform === "youtube" && activePlayback.youtubeVideoId,
  );

  const effectiveVideoUrl = useMemo(() => {
    if (!activePlayback || isYouTubePlayback) return null;
    if (activePlayback.directVideoUrl && !fallbackToProxy) {
      return activePlayback.directVideoUrl;
    }
    return activePlayback.proxyVideoUrl;
  }, [activePlayback, fallbackToProxy, isYouTubePlayback]);

  const effectiveAudioUrl = useMemo(() => {
    if (!activePlayback || isYouTubePlayback || !activePlayback.hasAudioTrack) return null;
    if (activePlayback.directAudioUrl && !fallbackToProxy) {
      return activePlayback.directAudioUrl;
    }
    return activePlayback.proxyAudioUrl;
  }, [activePlayback, fallbackToProxy, isYouTubePlayback]);

  const activeWallpaper = useMemo(() => {
    if (prefs.backgroundType === "wallpaper") {
      return wallpapers.find((w) => w.id === prefs.backgroundId) ?? wallpapers[0];
    }
    return wallpapers[0];
  }, [prefs.backgroundId, prefs.backgroundType, wallpapers]);

  const activeVideoMeta = useMemo(() => {
    if (prefs.backgroundType !== "video") return null;
    return (
      presets.find((v) => v.id === prefs.backgroundId) ??
      history.find((v) => v.id === prefs.backgroundId) ??
      null
    );
  }, [history, prefs.backgroundId, prefs.backgroundType, presets]);

  const customWallpaperCount = useMemo(
    () => wallpapers.filter((w) => !w.isPreset).length,
    [wallpapers],
  );

  const showBiliCookieHint = useMemo(() => {
    if (!activePlayback || activePlayback.platform !== "bilibili" || bilibiliCookieConfigured) {
      return false;
    }
    const maxHeight = Math.max(0, ...activePlayback.availableQualities.map((q) => q.height));
    return maxHeight <= 480;
  }, [activePlayback, bilibiliCookieConfigured]);

  async function toggleBrowserFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      toast.error("当前浏览器不支持或阻止了全屏切换");
    }
  }

  async function handleWallpaperUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (customWallpaperCount >= FOCUS_MAX_CUSTOM_WALLPAPERS) {
      toast.error(`最多只能上传 ${FOCUS_MAX_CUSTOM_WALLPAPERS} 张自定义壁纸，请先删除旧壁纸`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("壁纸文件大小不能超过 10MB");
      return;
    }

    setUploadingWallpaper(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/focus/wallpapers", { method: "POST", body: form });
      const payload = (await res.json()) as {
        data: FocusWallpaperItem | null;
        error: { message?: string } | null;
      };
      if (!res.ok || payload.error || !payload.data) {
        throw new Error(payload.error?.message || "上传壁纸失败");
      }
      const created = payload.data;
      setWallpapers((prev) => {
        const presetOnes = prev.filter((w) => w.isPreset);
        const customOnes = prev.filter((w) => !w.isPreset);
        return [...presetOnes, created, ...customOnes];
      });
      updatePrefs((prev) => ({
        ...prev,
        backgroundType: "wallpaper",
        backgroundId: created.id,
      }));
      toast.success("壁纸已上传至云端并应用");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "上传壁纸失败");
    } finally {
      setUploadingWallpaper(false);
    }
  }

  async function handleDeleteWallpaper(wp: FocusWallpaperItem) {
    if (wp.isPreset) return;
    setDeletingWpId(wp.id);
    try {
      const res = await apiFetch<{ deleted: boolean; prefs: FocusImmersivePrefs }>(
        `/api/focus/wallpapers/${wp.id}`,
        { method: "DELETE" },
      );
      setWallpapers((prev) => prev.filter((item) => item.id !== wp.id));
      if (prefs.backgroundType === "wallpaper" && prefs.backgroundId === wp.id) {
        setPrefs(res.prefs);
      }
      toast.success("已删除云端壁纸");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "删除壁纸失败");
    } finally {
      setDeletingWpId(null);
    }
  }

  async function handleParseVideo(event: React.FormEvent) {
    event.preventDefault();
    const raw = videoInput.trim();
    if (!raw) {
      toast.error("请粘贴哔哩哔哩、抖音或 YouTube 链接 / 分享口令");
      return;
    }
    setParsingVideo(true);
    setFallbackToProxy(false);
    setVideoReady(false);
    setAudioBlocked(false);
    setVideoPaused(false);
    setVideoCurrentTime(0);
    setVideoDuration(0);
    setSeekingTime(null);
    setMediaSize(null);
    setYtQualityKey(null);
    setYtQualityLabel(null);
    setYtAvailableQualities([]);
    pendingSeekTimeRef.current = 0;
    try {
      const res = await apiFetch<{ video: FocusVideoItem; playback: FocusVideoPlayback }>(
        "/api/focus/videos/parse",
        {
          method: "POST",
          ...jsonBody({ input: raw }),
        },
      );
      mergeUpdatedVideoItem(res.video);
      setActivePlayback(res.playback);
      if (res.playback.platform === "youtube") {
        setMediaSize(
          res.playback.isPortraitHint ? { width: 9, height: 16 } : { width: 16, height: 9 },
        );
        if (res.video.durationSec) {
          setVideoDuration(res.video.durationSec);
        }
      }
      autoResumedVideoIdRef.current = res.video.id;
      updatePrefs((prev) => ({
        ...prev,
        backgroundType: "video",
        backgroundId: res.video.id,
      }));
      setVideoInput("");
      toast.success(`解析成功：${res.video.title}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "视频解析失败";
      toast.error(message);
      if (message.includes("TikHub API Key")) {
        setTikhubConfigured(false);
      }
    } finally {
      setParsingVideo(false);
    }
  }

  async function handleDeleteVideoHistory(item: FocusVideoItem) {
    if (item.isPreset) return;
    setDeletingVideoId(item.id);
    try {
      const res = await apiFetch<{ deleted: boolean; prefs: FocusImmersivePrefs }>(
        `/api/focus/videos/${item.id}`,
        { method: "DELETE" },
      );
      setHistory((prev) => prev.filter((v) => v.id !== item.id));
      if (prefs.backgroundType === "video" && prefs.backgroundId === item.id) {
        setActivePlayback(null);
        setPrefs(res.prefs);
      }
      toast.success("已删除解析历史记录");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "删除失败");
    } finally {
      setDeletingVideoId(null);
    }
  }

  function unlockAudioNow(overrideVolume?: number) {
    const nextVol =
      overrideVolume !== undefined
        ? Math.max(1, Math.min(100, Math.round(overrideVolume)))
        : resolveUnmuteVolume(prefs.volume, lastNonZeroVolumeRef.current);
    setAudioBlocked(false);
    updatePrefs((prev) => ({
      ...prev,
      muted: false,
      volume:
        overrideVolume !== undefined
          ? nextVol
          : prev.volume > 0
            ? prev.volume
            : nextVol,
    }));

    if (isYouTubePlayback) {
      ytPlayerRef.current?.unmuteAndPlay(nextVol, !videoPaused);
      return;
    }

    const audioEl = audioRef.current;
    const videoEl = videoRef.current;
    if (audioEl) {
      audioEl.muted = false;
      audioEl.volume = nextVol / 100;
      if (videoEl) {
        syncAudioTimeIfNeeded(audioEl, videoEl, 0.5);
      }
      if (!videoEl || !videoEl.paused) {
        attemptAudioPlay(audioEl);
      }
    } else if (videoEl) {
      videoEl.muted = false;
      videoEl.volume = nextVol / 100;
      if (videoEl.paused && !videoPaused) {
        void videoEl.play().catch((err) => {
          if (isAutoplayNotAllowedError(err)) {
            setAudioBlocked(true);
          }
        });
      }
    }
  }

  function muteAudioNow() {
    setAudioBlocked(false);
    updatePrefs((prev) => ({ ...prev, muted: true }));
    if (isYouTubePlayback) {
      ytPlayerRef.current?.setVolume(prefs.volume, true);
      return;
    }
    const audioEl = audioRef.current;
    const videoEl = videoRef.current;
    if (audioEl) {
      audioEl.muted = true;
    } else if (videoEl) {
      videoEl.muted = true;
    }
  }

  function handleVolumeSliderChange(val: number) {
    if (val <= 0) {
      setAudioBlocked(false);
      updatePrefs((prev) => ({ ...prev, volume: 0, muted: true }));
      return;
    }
    if (audioBlocked || prefs.muted) {
      unlockAudioNow(val);
      return;
    }
    updatePrefs((prev) => ({ ...prev, volume: val, muted: false }));
  }

  function handleWidgetPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, a, select, textarea, [data-no-drag]")) {
      return;
    }

    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startX = prefs.widgetPosX;
    const startY = prefs.widgetPosY;
    let moved = false;
    let latestX = startX;
    let latestY = startY;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startClientX;
      const dy = moveEvent.clientY - startClientY;
      if (!moved && Math.hypot(dx, dy) <= 4) {
        return;
      }
      if (!moved) {
        moved = true;
        setIsDraggingWidget(true);
      }

      const vw = Math.max(window.innerWidth, 320);
      const vh = Math.max(window.innerHeight, 320);
      let rawX = startX + (dx / vw) * 100;
      let rawY = startY + (dy / vh) * 100;
      if (Math.abs(rawX - 50) <= 1.5) rawX = 50;
      if (Math.abs(rawY - 50) <= 1.5) rawY = 50;

      latestX = Math.round(Math.min(90, Math.max(10, rawX)));
      latestY = Math.round(Math.min(86, Math.max(14, rawY)));
      setDragPos({ x: latestX, y: latestY });
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      if (moved) {
        setIsDraggingWidget(false);
        setDragPos(null);
        updatePrefs((prev) => ({
          ...prev,
          widgetPosX: latestX,
          widgetPosY: latestY,
        }));
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  function toggleVideoPlayback() {
    if (isYouTubePlayback) {
      if (videoPaused) {
        ytPlayerRef.current?.play();
        setVideoPaused(false);
      } else {
        ytPlayerRef.current?.pause();
        setVideoPaused(true);
      }
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    const a = audioRef.current;
    if (v.paused) {
      if (!effectiveAudioUrl) {
        v.muted = prefs.muted;
        v.volume = Math.max(0, Math.min(1, prefs.volume / 100));
      }
      void v
        .play()
        .then(() => {
          setVideoPaused(false);
          if (a && !prefs.muted) {
            syncAudioTimeIfNeeded(a, v, 0.5);
            a.volume = Math.max(0, Math.min(1, prefs.volume / 100));
            a.muted = false;
            attemptAudioPlay(a);
          } else {
            setAudioBlocked(false);
          }
        })
        .catch((err) => {
          if (isAutoplayNotAllowedError(err)) {
            v.muted = true;
            setAudioBlocked(true);
            void v.play().then(() => setVideoPaused(false)).catch(() => {});
          }
        });
    } else {
      v.pause();
      a?.pause();
      setVideoPaused(true);
    }
  }

  function commitVideoSeek(nextSec: number) {
    if (isYouTubePlayback) {
      const maxDur = videoDuration > 0 ? videoDuration : (activeVideoMeta?.durationSec ?? 0);
      const clamped = Math.max(0, maxDur > 0.5 ? Math.min(nextSec, maxDur - 0.3) : nextSec);
      ytPlayerRef.current?.seekTo(clamped);
      setVideoCurrentTime(clamped);
      setSeekingTime(null);
      return;
    }
    const v = videoRef.current;
    const a = audioRef.current;
    const maxDur =
      videoDuration > 0
        ? videoDuration
        : v && Number.isFinite(v.duration) && v.duration > 0
          ? v.duration
          : activeVideoMeta?.durationSec ?? 0;
    const clamped = Math.max(0, maxDur > 0.2 ? Math.min(nextSec, maxDur - 0.1) : nextSec);

    if (v) {
      v.currentTime = clamped;
    }
    if (a && Number.isFinite(a.duration) && a.duration > 0) {
      a.currentTime = clamped % a.duration;
    }
    setVideoCurrentTime(clamped);
    setSeekingTime(null);
  }

  function handleDefaultQualityChange(nextPref: FocusVideoQualityPref) {
    updatePrefs((prev) => ({ ...prev, preferredQuality: nextPref }));
    if (isVideoMode && activePlayback) {
      void playVideoItem(activePlayback.id, {
        quality: nextPref,
        preserveTime: true,
      });
    }
  }

  if (!open || !mounted) return null;

  const isVideoMode = prefs.backgroundType === "video";
  const hasActiveVideoPlayer = Boolean(
    isVideoMode && (isYouTubePlayback || effectiveVideoUrl),
  );
  const hudQualities = isYouTubePlayback
    ? ytAvailableQualities
    : (activePlayback?.availableQualities ?? []);
  const hudCurrentQualityKey = isYouTubePlayback
    ? ytQualityKey
    : (activePlayback?.qualityKey ?? null);
  const hudCurrentQualityLabel = isYouTubePlayback
    ? ytQualityLabel || activePlayback?.streamQuality || "YouTube 自动"
    : activePlayback?.streamQuality || "清晰度";
  const currentBgLabel = isVideoMode
    ? activeVideoMeta?.title || activePlayback?.title || "视频背景"
    : activeWallpaper?.label || "静态壁纸";
  const displayPosX = dragPos?.x ?? prefs.widgetPosX;
  const displayPosY = dragPos?.y ?? prefs.widgetPosY;
  const effectiveVideoDuration =
    videoDuration > 0 ? videoDuration : (activeVideoMeta?.durationSec ?? 0);
  const displayedVideoTime = seekingTime ?? videoCurrentTime;
  const videoProgressPct =
    effectiveVideoDuration > 0
      ? Math.min(100, Math.max(0, (displayedVideoTime / effectiveVideoDuration) * 100))
      : 0;
  const activeVideoCoverUrl = activePlayback?.coverUrl || activeVideoMeta?.coverUrl || null;
  const resolvedVideoFit = isVideoMode
    ? resolveEffectiveVideoFit(
        prefs.videoFitMode,
        mediaSize?.width ?? 0,
        mediaSize?.height ?? 0,
        viewportSize.width,
        viewportSize.height,
      )
    : "cover";
  const isPortraitVideo = Boolean(
    mediaSize && mediaSize.width > 0 && mediaSize.height > 0 && mediaSize.width / mediaSize.height < 0.92,
  );
  const videoObjectClass = resolvedVideoFit === "cover" ? "object-cover" : "object-contain";

  return createPortal(
    <div
      ref={containerRef}
      onMouseMove={pokeHud}
      onPointerDown={() => {
        pokeHud();
        if (qualityMenuOpen) setQualityMenuOpen(false);
      }}
      className="fixed inset-0 z-50 overflow-hidden bg-neutral-950 text-white select-none"
    >
      {/* Background Layer */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden bg-black"
        style={{
          filter: prefs.blurPx > 0 ? `blur(${prefs.blurPx}px)` : undefined,
          transform: prefs.blurPx > 0 ? `scale(${1 + prefs.blurPx * 0.005})` : undefined,
          transition: "filter 220ms ease, transform 220ms ease",
        }}
      >
        {/* Ambient blurred backdrop for portrait/letterboxed video */}
        {isVideoMode && resolvedVideoFit === "ambient" ? (
          activeVideoCoverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeVideoCoverUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full scale-[1.16] object-cover opacity-85 blur-[42px] brightness-[0.55] saturate-125 transition-opacity duration-500"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(42,46,62,0.92)_0%,rgba(8,9,14,1)_100%)]"
            />
          )
        ) : null}

        {/* Base Cover / Static Wallpaper */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={
            isVideoMode
              ? activeVideoCoverUrl || activeWallpaper?.url
              : activeWallpaper?.url
          }
          alt={currentBgLabel}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            if (!isVideoMode) return;
            // YouTube hqdefault thumbnails are 4:3 with black bars; avoid overriding 16:9 / 9:16 video aspect.
            if (activePlayback?.platform === "youtube" || activeVideoMeta?.platform === "youtube") {
              if (!mediaSize) {
                setMediaSize(
                  activePlayback?.isPortraitHint ? { width: 9, height: 16 } : { width: 16, height: 9 },
                );
              }
              return;
            }
            const img = e.currentTarget;
            if (!mediaSize && img.naturalWidth > 0 && img.naturalHeight > 0) {
              setMediaSize({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
          className={cn(
            "relative h-full w-full transition-opacity duration-500",
            isVideoMode ? videoObjectClass : "object-cover",
            resolvedVideoFit === "ambient" && "drop-shadow-[0_0_48px_rgba(0,0,0,0.65)]",
          )}
        />

        {/* YouTube Official IFrame Player Layer */}
        {isVideoMode && isYouTubePlayback && activePlayback?.youtubeVideoId ? (
          <YouTubeBackgroundPlayer
            key={activePlayback.youtubeVideoId}
            ref={ytPlayerRef}
            videoId={activePlayback.youtubeVideoId}
            volume={prefs.volume}
            muted={prefs.muted}
            resolvedFit={resolvedVideoFit}
            mediaWidth={mediaSize?.width ?? (activePlayback.isPortraitHint ? 9 : 16)}
            mediaHeight={mediaSize?.height ?? (activePlayback.isPortraitHint ? 16 : 9)}
            viewportWidth={viewportSize.width}
            viewportHeight={viewportSize.height}
            ready={videoReady}
            onVideoReady={() => setVideoReady(true)}
            onPausedChange={setVideoPaused}
            onTimeUpdate={(ct, dur) => {
              if (!isRangeDraggingRef.current && !isSeekingRef.current) {
                setVideoCurrentTime(ct);
              }
              if (dur > 0) {
                setVideoDuration(dur);
              }
            }}
            onAudioBlockedChange={setAudioBlocked}
            onQualityInfo={(currentKey, currentLabel, available) => {
              setYtQualityKey(currentKey);
              setYtQualityLabel(currentLabel);
              setYtAvailableQualities(available);
            }}
            onError={(msg) => {
              setVideoReady(false);
              toast.error(msg);
            }}
          />
        ) : null}

        {/* Video Stream Layer */}
        {isVideoMode && effectiveVideoUrl ? (
          <video
            key={`${activePlayback?.id ?? ""}-${activePlayback?.qualityKey ?? ""}-${fallbackToProxy ? "proxy" : "primary"}`}
            ref={videoRef}
            src={effectiveVideoUrl}
            autoPlay
            loop
            playsInline
            muted={Boolean(effectiveAudioUrl) || prefs.muted}
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (!v) return;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setMediaSize({ width: v.videoWidth, height: v.videoHeight });
              }
              if (Number.isFinite(v.duration) && v.duration > 0) {
                setVideoDuration(v.duration);
              }
              const seekSec = pendingSeekTimeRef.current;
              if (seekSec > 0) {
                const maxDur = Number.isFinite(v.duration) && v.duration > 1 ? v.duration - 0.5 : seekSec;
                v.currentTime = Math.min(seekSec, maxDur);
                setVideoCurrentTime(v.currentTime);
                const a = audioRef.current;
                if (a && Number.isFinite(a.duration) && a.duration > 0) {
                  a.currentTime = v.currentTime % a.duration;
                }
                pendingSeekTimeRef.current = 0;
              }
            }}
            onResize={() => {
              const v = videoRef.current;
              if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                setMediaSize({ width: v.videoWidth, height: v.videoHeight });
              }
            }}
            onDurationChange={() => {
              const v = videoRef.current;
              if (v && Number.isFinite(v.duration) && v.duration > 0) {
                setVideoDuration(v.duration);
              }
            }}
            onCanPlay={() => {
              setVideoReady(true);
              const v = videoRef.current;
              if (!v) return;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setMediaSize({ width: v.videoWidth, height: v.videoHeight });
              }
              if (!effectiveAudioUrl) {
                v.volume = Math.max(0, Math.min(1, prefs.volume / 100));
                v.muted = prefs.muted;
                if (!prefs.muted && !videoPaused) {
                  void v.play().catch((err) => {
                    if (isAutoplayNotAllowedError(err)) {
                      v.muted = true;
                      setAudioBlocked(true);
                      void v.play().catch(() => {});
                    }
                  });
                }
              }
            }}
            onPlay={() => {
              setVideoPaused(false);
              const a = audioRef.current;
              const v = videoRef.current;
              if (a && v) {
                a.volume = Math.max(0, Math.min(1, prefs.volume / 100));
                a.muted = prefs.muted;
                if (!prefs.muted) {
                  syncAudioTimeIfNeeded(a, v, 0.6);
                  if (a.paused) {
                    attemptAudioPlay(a);
                  }
                }
              }
            }}
            onPause={() => {
              setVideoPaused(true);
              audioRef.current?.pause();
            }}
            onWaiting={() => {
              audioRef.current?.pause();
            }}
            onPlaying={() => {
              setVideoPaused(false);
              const a = audioRef.current;
              const v = videoRef.current;
              if (a && v && !prefs.muted) {
                a.volume = Math.max(0, Math.min(1, prefs.volume / 100));
                a.muted = false;
                syncAudioTimeIfNeeded(a, v, 0.6);
                if (a.paused) {
                  attemptAudioPlay(a);
                }
              }
            }}
            onTimeUpdate={() => {
              const a = audioRef.current;
              const v = videoRef.current;
              if (v && !isRangeDraggingRef.current && seekingTime === null) {
                setVideoCurrentTime(v.currentTime);
              }
              if (a && v && !v.paused && !prefs.muted && !audioBlocked && !a.seeking) {
                if (a.paused && a.readyState >= 2) {
                  syncAudioTimeIfNeeded(a, v, 0.6);
                  attemptAudioPlay(a);
                } else if (!a.paused) {
                  syncAudioTimeIfNeeded(a, v, 0.75);
                }
              }
            }}
            onError={() => {
              if (activePlayback?.directVideoUrl && !fallbackToProxy) {
                setFallbackToProxy(true);
                return;
              }
              if (
                activePlayback &&
                activePlayback.platform !== "youtube" &&
                !loadingVideoId
              ) {
                const refreshKey = `${activePlayback.id}:${activePlayback.qualityKey ?? ""}`;
                if (autoRefreshedVideoKeyRef.current !== refreshKey) {
                  autoRefreshedVideoKeyRef.current = refreshKey;
                  void playVideoItem(activePlayback.id, {
                    forceRefresh: true,
                    quality: activePlayback.qualityKey ?? undefined,
                    preserveTime: true,
                  });
                  return;
                }
              }
              setVideoReady(false);
              toast.error("视频流播放失败，可尝试在右侧抽屉点击刷新流地址或切换画质");
            }}
            className={cn(
              "absolute inset-0 h-full w-full transition-opacity duration-500",
              videoObjectClass,
              resolvedVideoFit === "ambient" && "drop-shadow-[0_0_48px_rgba(0,0,0,0.65)]",
              videoReady ? "opacity-100" : "opacity-0",
            )}
          />
        ) : null}

        {/* Paired Separate Audio Track (Bilibili DASH / YouTube HD) */}
        {isVideoMode && effectiveAudioUrl ? (
          <audio
            key={`${activePlayback?.id ?? ""}-${activePlayback?.qualityKey ?? ""}-audio-${fallbackToProxy ? "proxy" : "primary"}`}
            ref={audioRef}
            src={effectiveAudioUrl}
            preload="auto"
            autoPlay={!prefs.muted}
            loop
            playsInline
            muted={prefs.muted}
            onCanPlay={() => {
              const a = audioRef.current;
              const v = videoRef.current;
              if (!a || prefs.muted) return;
              a.volume = Math.max(0, Math.min(1, prefs.volume / 100));
              a.muted = false;
              if (v && !v.paused) {
                syncAudioTimeIfNeeded(a, v, 0.75);
                if (a.paused) {
                  attemptAudioPlay(a);
                }
              }
            }}
            onPlaying={() => {
              const a = audioRef.current;
              if (a && !a.muted) {
                setAudioBlocked(false);
              }
            }}
            onError={() => {
              if (activePlayback?.directAudioUrl && !fallbackToProxy) {
                setFallbackToProxy(true);
                return;
              }
              if (
                activePlayback &&
                activePlayback.platform !== "youtube" &&
                !loadingVideoId
              ) {
                const refreshKey = `${activePlayback.id}:${activePlayback.qualityKey ?? ""}`;
                if (autoRefreshedAudioKeyRef.current !== refreshKey) {
                  autoRefreshedAudioKeyRef.current = refreshKey;
                  void playVideoItem(activePlayback.id, {
                    forceRefresh: true,
                    quality: activePlayback.qualityKey ?? undefined,
                    preserveTime: true,
                  });
                  return;
                }
              }
              toast.error("背景音轨加载失败，可尝试在右侧抽屉刷新视频流或切换清晰度");
            }}
          />
        ) : null}
      </div>

      {/* Dimming & Vignette Overlay */}
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-200"
        style={{
          background: `radial-gradient(circle at center, rgba(0,0,0,${(prefs.dimOpacity * 0.72) / 100}) 0%, rgba(0,0,0,${Math.min(0.92, (prefs.dimOpacity + 18) / 100)}) 100%)`,
        }}
      />

      {/* Center Snap Guide Lines during Widget Drag */}
      {isDraggingWidget ? (
        <div className="pointer-events-none fixed inset-0 z-10">
          {displayPosX === 50 ? (
            <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-white/40" />
          ) : null}
          {displayPosY === 50 ? (
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-white/40" />
          ) : null}
        </div>
      ) : null}

      {/* Top HUD Bar */}
      <header
        onMouseEnter={() => setHoveringControls(true)}
        onMouseLeave={() => setHoveringControls(false)}
        className={cn(
          "relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-4 transition-all duration-300 sm:px-8 sm:py-6",
          hudVisible ? "translate-y-0 opacity-100" : "-translate-y-3 pointer-events-none opacity-0",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:bg-white/15"
          >
            <ArrowLeft className="size-3.5" />
            退出沉浸
          </button>
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3.5 py-1.5 text-xs text-white/85 backdrop-blur-md sm:inline-flex">
            <span className="max-w-[200px] truncate font-medium">
              {focusTitle.trim() || "深度专注"}
            </span>
            {linkedLabel ? (
              <>
                <span className="text-white/40">·</span>
                <span className="max-w-[160px] truncate text-white/70">{linkedLabel}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDrawerTab(isVideoMode ? "video" : "wallpaper");
              setDrawerOpen(true);
            }}
            className="hidden max-w-[220px] items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white/85 backdrop-blur-md transition-colors hover:bg-white/15 md:inline-flex"
          >
            {isVideoMode ? <Film className="size-3.5 shrink-0" /> : <ImageIcon className="size-3.5 shrink-0" />}
            <span className="truncate">{currentBgLabel}</span>
            {loadingVideoId ? <Loader2 className="size-3 shrink-0 animate-spin" /> : null}
          </button>

          {/* Video Quality Selector */}
          {isVideoMode && activePlayback && (hudQualities.length > 0 || isYouTubePlayback) ? (
            <div className="relative" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setQualityMenuOpen((prev) => !prev)}
                className="inline-flex h-9 items-center gap-1 rounded-full border border-white/15 bg-black/35 px-3 font-mono text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:bg-white/15"
              >
                <span>{hudCurrentQualityLabel}</span>
                <ChevronDown className={cn("size-3.5 transition-transform", qualityMenuOpen && "rotate-180")} />
              </button>

              {qualityMenuOpen ? (
                <div className="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/90 p-1.5 text-white shadow-2xl backdrop-blur-xl">
                  <p className="px-2.5 py-1.5 text-[11px] font-medium text-white/55">
                    {isYouTubePlayback
                      ? "切换画质（YouTube 官方直连）"
                      : "切换画质（复用缓存，不扣额度）"}
                  </p>
                  {hudQualities.length > 0 ? (
                    <div className="space-y-0.5">
                      {hudQualities.map((q) => {
                        const active = hudCurrentQualityKey === q.key;
                        return (
                          <button
                            key={q.key}
                            type="button"
                            onClick={() => {
                              setQualityMenuOpen(false);
                              if (active) return;
                              if (isYouTubePlayback) {
                                ytPlayerRef.current?.setQuality(q.key);
                                setYtQualityKey(q.key);
                                setYtQualityLabel(q.label);
                                toast.success(`已请求切换清晰度为 ${q.label}`);
                                return;
                              }
                              void playVideoItem(activePlayback.id, {
                                quality: q.key,
                                preserveTime: true,
                              });
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors",
                              active
                                ? "bg-white text-neutral-950 font-semibold"
                                : "text-white/85 hover:bg-white/10",
                            )}
                          >
                            <span className="font-mono">{q.label}</span>
                            {active ? <Check className="size-3.5" /> : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {isYouTubePlayback ? (
                    <div className="mt-1 border-t border-white/10 px-2.5 pt-2 pb-1 text-[11px] leading-relaxed text-white/65">
                      由 YouTube 官方播放器直连播放，自动适配当前网络画质
                    </div>
                  ) : showBiliCookieHint ? (
                    <div className="mt-1.5 border-t border-white/10 px-2.5 pt-2 pb-1 text-[11px] leading-relaxed text-amber-200/90">
                      <p>未配置 B 站 Cookie，免登接口仅返回 ≤480P。配置后可解锁 720P / 1080P / 4K。</p>
                      <Link
                        href="/settings?tab=security"
                        onClick={onClose}
                        className="mt-1 inline-block font-medium text-amber-300 underline underline-offset-2 hover:text-amber-100"
                      >
                        前往安全与 API 配置 →
                      </Link>
                    </div>
                  ) : activePlayback.platform === "bilibili" &&
                    bilibiliCookieConfigured &&
                    Math.max(0, ...activePlayback.availableQualities.map((q) => q.height)) <= 480 ? (
                    <div className="mt-1.5 border-t border-white/10 px-2.5 pt-2 pb-1 text-[11px] leading-relaxed text-white/75">
                      <p>当前为旧缓存或未加载高清流，可点下方刷新获取最高画质：</p>
                      <button
                        type="button"
                        onClick={() => {
                          setQualityMenuOpen(false);
                          void playVideoItem(activePlayback.id, {
                            forceRefresh: true,
                            preserveTime: true,
                          });
                        }}
                        className="mt-1 inline-flex items-center gap-1 font-medium text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
                      >
                        <RefreshCw className="size-3" />
                        重新获取高清画质
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/25"
          >
            <SlidersHorizontal className="size-3.5" />
            背景与布局
          </button>

          <button
            type="button"
            onClick={() => void toggleBrowserFullscreen()}
            aria-label={isFullscreen ? "退出浏览器全屏" : "进入浏览器全屏"}
            className="grid size-9 place-items-center rounded-full border border-white/15 bg-black/35 text-white/90 backdrop-blur-md transition-colors hover:bg-white/15"
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        </div>
      </header>

      {/* Draggable & Scalable Focus Clock Stage */}
      <main className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        <div
          onPointerDown={handleWidgetPointerDown}
          onMouseEnter={() => setHoveringControls(true)}
          onMouseLeave={() => setHoveringControls(false)}
          style={{
            left: `${displayPosX}%`,
            top: `${displayPosY}%`,
            transform: `translate(-50%, -50%) scale(${prefs.widgetScale / 100})`,
            transformOrigin: "center center",
            backgroundColor: prefs.widgetGlass
              ? `rgba(12, 12, 18, ${prefs.widgetGlassOpacity / 100})`
              : undefined,
          }}
          className={cn(
            "pointer-events-auto group absolute flex w-[min(92vw,540px)] flex-col items-center rounded-3xl px-6 py-5 text-center transition-[box-shadow,background-color,border-color] duration-200",
            prefs.widgetGlass
              ? cn(
                  "border border-white/20 shadow-[0_14px_48px_rgba(0,0,0,0.4)] backdrop-blur-xl",
                  isDraggingWidget
                    ? "cursor-grabbing ring-1 ring-white/45"
                    : "cursor-grab",
                )
              : isDraggingWidget
                ? "cursor-grabbing bg-black/35 ring-1 ring-white/35 backdrop-blur-md"
                : "cursor-grab hover:bg-black/15",
          )}
        >
          {/* Hover Drag Handle Pill */}
          <div
            className={cn(
              "mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[10px] text-white/75 backdrop-blur-md transition-opacity duration-200",
              isDraggingWidget
                ? "opacity-100"
                : hudVisible
                  ? "opacity-0 group-hover:opacity-100"
                  : "opacity-0",
            )}
          >
            <GripHorizontal className="size-3" />
            <span>
              {isDraggingWidget
                ? `位置 ${displayPosX}% , ${displayPosY}%`
                : "按住此处可拖动位置"}
            </span>
          </div>

          <div
            className={cn(
              "mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-4 py-1 text-xs font-medium tracking-wide text-white/85 backdrop-blur-md transition-opacity duration-300",
              !hudVisible && timerState === "running" && "opacity-65",
            )}
          >
            <Sparkles className="size-3.5 text-amber-300" />
            <span>
              {timerState === "running"
                ? `${focusTitle.trim() || "深度专注"} · 进行中`
                : timerState === "paused"
                  ? "计时已暂停"
                  : mode === "countdown"
                    ? `番茄倒计时 · ${plannedMin} 分钟`
                    : "自由正计时"}
            </span>
          </div>

          <div className="font-mono text-[clamp(3.75rem,12vw,8.25rem)] font-semibold leading-none tracking-tight tabular-nums text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.5)]">
            {formatClock(displaySeconds)}
          </div>

          {/* Thin Glass Progress Bar */}
          <div className="mt-5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/15 backdrop-blur-xs">
            <div
              className="h-full rounded-full bg-white/90 transition-[width] duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-xs tabular-nums text-white/75 drop-shadow">
            <Coins className="size-3.5 text-amber-300" />
            {mode === "countdown"
              ? projectedCoins > 0
                ? `完整完成将奖励 +${projectedCoins} 金币`
                : `未满 ${minMinutesForCoins} 分钟发币门槛（完成计 +0 金币）`
              : projectedCoins > 0
                ? `当前已计 ${Math.floor(elapsedSec / 60)} 分钟（结算预计 +${projectedCoins} 金币）`
                : `当前已计 ${Math.floor(elapsedSec / 60)} 分钟（满 ${minMinutesForCoins} 分钟开始发币）`}
          </p>

          {/* Interactive Timer Controls */}
          <div
            className={cn(
              "mt-7 flex flex-col items-center gap-4 transition-all duration-300",
              hudVisible ? "translate-y-0 opacity-100" : "translate-y-3 pointer-events-none opacity-0",
            )}
          >
            {timerState === "idle" ? (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-black/35 p-1.5 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => onModeChange("countdown")}
                  className={cn(
                    "h-7 rounded-xl px-3 text-xs font-medium transition-colors",
                    mode === "countdown" ? "bg-white text-neutral-950" : "text-white/75 hover:text-white",
                  )}
                >
                  倒计时
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange("stopwatch")}
                  className={cn(
                    "h-7 rounded-xl px-3 text-xs font-medium transition-colors",
                    mode === "stopwatch" ? "bg-white text-neutral-950" : "text-white/75 hover:text-white",
                  )}
                >
                  正计时
                </button>
                {mode === "countdown" ? (
                  <>
                    <span className="mx-0.5 h-4 w-px bg-white/15" />
                    {POMODORO_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSelectPresetMin(m)}
                        className={cn(
                          "h-7 rounded-xl px-2.5 font-mono text-xs tabular-nums transition-colors",
                          plannedMin === m
                            ? "bg-white/25 font-semibold text-white"
                            : "text-white/70 hover:bg-white/10 hover:text-white",
                        )}
                      >
                        {m}m
                      </button>
                    ))}
                  </>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {timerState === "running" ? (
                <button
                  type="button"
                  onClick={onPause}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 bg-white/15 px-6 text-sm font-medium text-white backdrop-blur-md transition-all hover:bg-white/25"
                >
                  <Pause className="size-4" />
                  暂停
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStart}
                  disabled={submittingSession}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-neutral-950 shadow-lg transition-all hover:scale-[1.02] hover:bg-white/90 disabled:opacity-60"
                >
                  <Play className="size-4 fill-current" />
                  {timerState === "paused" ? "继续专注" : "开始专注"}
                </button>
              )}

              {timerState !== "idle" ? (
                <>
                  <button
                    type="button"
                    disabled={submittingSession}
                    onClick={onSettle}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 bg-black/40 px-5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/15 disabled:opacity-60"
                  >
                    {submittingSession ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="size-4" />
                    )}
                    提前结算
                  </button>
                  <button
                    type="button"
                    disabled={submittingSession}
                    onClick={onReset}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-black/30 px-4 text-sm text-white/80 backdrop-blur-md transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Square className="size-4" />
                    重置
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Floating Video Playback & Progress Bar */}
      {hasActiveVideoPlayer ? (
        <div
          onMouseEnter={() => setHoveringControls(true)}
          onMouseLeave={() => setHoveringControls(false)}
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            "fixed bottom-5 left-1/2 z-20 flex w-[min(92vw,680px)] -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-neutral-950/65 px-3.5 py-2 text-white shadow-2xl backdrop-blur-xl transition-all duration-300",
            hudVisible || seekingTime !== null
              ? "translate-y-0 opacity-100"
              : "pointer-events-none translate-y-3 opacity-0",
          )}
        >
          <button
            type="button"
            onClick={toggleVideoPlayback}
            aria-label={videoPaused ? "播放背景视频" : "暂停背景视频"}
            title={videoPaused ? "播放背景视频" : "暂停背景视频"}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-neutral-950 transition-transform hover:scale-105"
          >
            {videoPaused ? (
              <Play className="ml-0.5 size-3.5 fill-current" />
            ) : (
              <Pause className="size-3.5 fill-current" />
            )}
          </button>

          <span className="shrink-0 font-mono text-[11px] tabular-nums text-white/80">
            {formatClock(displayedVideoTime)}
          </span>

          <div className="relative flex flex-1 items-center">
            <div className="pointer-events-none h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-white/90"
                style={{ width: `${videoProgressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(1, effectiveVideoDuration)}
              step={0.1}
              value={Math.min(displayedVideoTime, Math.max(1, effectiveVideoDuration))}
              disabled={effectiveVideoDuration <= 0}
              aria-label="视频背景播放进度"
              onPointerDown={() => {
                isRangeDraggingRef.current = true;
              }}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSeekingTime(next);
                if (!isRangeDraggingRef.current) {
                  commitVideoSeek(next);
                }
              }}
              onPointerUp={(e) => {
                isRangeDraggingRef.current = false;
                commitVideoSeek(Number(e.currentTarget.value));
              }}
              onPointerCancel={() => {
                isRangeDraggingRef.current = false;
                setSeekingTime(null);
              }}
              className="absolute inset-0 h-5 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>

          <span className="shrink-0 font-mono text-[11px] tabular-nums text-white/60">
            {effectiveVideoDuration > 0 ? formatClock(effectiveVideoDuration) : "--:--"}
          </span>

          <span className="h-4 w-px bg-white/15" />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (audioBlocked || prefs.muted) {
                  unlockAudioNow();
                } else {
                  muteAudioNow();
                }
              }}
              aria-label={prefs.muted || audioBlocked ? "开启视频声音" : "静音背景视频"}
              title={audioBlocked ? "点击开启原声" : prefs.muted ? "取消静音" : "静音"}
              className={cn(
                "inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full transition-colors",
                audioBlocked
                  ? "bg-amber-500/30 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/45"
                  : "w-7 text-white/80 hover:bg-white/15 hover:text-white",
              )}
            >
              {prefs.muted || audioBlocked ? (
                <VolumeX className="size-3.5" />
              ) : (
                <Volume2 className="size-3.5" />
              )}
              {audioBlocked ? <span>开启原声</span> : null}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={prefs.muted ? 0 : prefs.volume}
              onChange={(e) => handleVolumeSliderChange(Number(e.target.value))}
              aria-label="底部控制条视频音量"
              className="hidden w-20 cursor-pointer accent-white sm:block"
            />
          </div>
        </div>
      ) : null}

      {/* Right Glass Background & Layout Drawer */}
      <aside
        onMouseEnter={() => setHoveringControls(true)}
        onMouseLeave={() => setHoveringControls(false)}
        className={cn(
          "fixed inset-y-0 right-0 z-30 flex w-full max-w-[410px] flex-col border-l border-white/15 bg-neutral-950/82 text-white shadow-2xl backdrop-blur-2xl transition-transform duration-300",
          drawerOpen ? "translate-x-0" : "translate-x-full",
        )}
        aria-hidden={!drawerOpen}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-white">沉浸背景与组件布局</h2>
            <p className="mt-0.5 text-[11px] text-white/60">
              壁纸、视频解析历史、画质及组件位置缩放均云端同步
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="关闭背景设置抽屉"
            className="grid size-8 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Drawer Segmented Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-white/10 p-2.5">
          {(
            [
              { id: "wallpaper", label: "壁纸背景", icon: ImageIcon },
              { id: "video", label: "视频背景", icon: Film },
              { id: "visual", label: "画面布局", icon: SlidersHorizontal },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDrawerTab(tab.id)}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-colors",
                drawerTab === tab.id
                  ? "bg-white text-neutral-950 shadow-xs"
                  : "text-white/75 hover:bg-white/10 hover:text-white",
              )}
            >
              <tab.icon className="size-3.5" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {drawerTab === "wallpaper" ? (
            <>
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-white/80">系统预设壁纸（3）</h3>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {wallpapers
                    .filter((w) => w.isPreset)
                    .map((wp) => {
                      const selected =
                        prefs.backgroundType === "wallpaper" && prefs.backgroundId === wp.id;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() =>
                            updatePrefs((prev) => ({
                              ...prev,
                              backgroundType: "wallpaper",
                              backgroundId: wp.id,
                            }))
                          }
                          className={cn(
                            "group relative aspect-[16/10] overflow-hidden rounded-xl border text-left transition-all",
                            selected
                              ? "border-white ring-2 ring-white/50"
                              : "border-white/15 opacity-85 hover:opacity-100",
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={wp.url}
                            alt={wp.label}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1">
                            <p className="truncate text-[10px] text-white/90">{wp.label}</p>
                          </div>
                          {selected ? (
                            <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-white text-neutral-950">
                              <Check className="size-3" />
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-white/80">
                    我的云端壁纸（{customWallpaperCount} / {FOCUS_MAX_CUSTOM_WALLPAPERS}）
                  </h3>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(e) => void handleWallpaperUpload(e)}
                  />
                  <button
                    type="button"
                    disabled={
                      uploadingWallpaper || customWallpaperCount >= FOCUS_MAX_CUSTOM_WALLPAPERS
                    }
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {uploadingWallpaper ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Upload className="size-3.5" />
                    )}
                    {customWallpaperCount >= FOCUS_MAX_CUSTOM_WALLPAPERS ? "已达 6 张上限" : "上传壁纸"}
                  </button>
                </div>

                {customWallpaperCount === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/20 bg-white/[0.03] px-4 py-7 text-center">
                    <ImageIcon className="mx-auto size-6 text-white/40" />
                    <p className="mt-2 text-xs text-white/70">
                      支持 JPG / PNG / WebP / GIF / AVIF，单张最大 10MB，最多上传 6 张并保存在云端。
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {wallpapers
                      .filter((w) => !w.isPreset)
                      .map((wp) => {
                        const selected =
                          prefs.backgroundType === "wallpaper" && prefs.backgroundId === wp.id;
                        return (
                          <div
                            key={wp.id}
                            className={cn(
                              "group relative aspect-[16/10] overflow-hidden rounded-xl border transition-all",
                              selected
                                ? "border-white ring-2 ring-white/50"
                                : "border-white/15 hover:border-white/40",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updatePrefs((prev) => ({
                                  ...prev,
                                  backgroundType: "wallpaper",
                                  backgroundId: wp.id,
                                }))
                              }
                              className="h-full w-full text-left"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={wp.url}
                                alt={wp.label}
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2.5 py-1.5">
                                <p className="truncate pr-6 text-[11px] text-white/90">{wp.label}</p>
                              </div>
                            </button>

                            {selected ? (
                              <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-white text-neutral-950">
                                <Check className="size-3" />
                              </span>
                            ) : null}

                            <button
                              type="button"
                              disabled={deletingWpId === wp.id}
                              onClick={() => void handleDeleteWallpaper(wp)}
                              aria-label={`删除壁纸 ${wp.label}`}
                              title="删除壁纸"
                              className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-white/80 opacity-90 transition-colors hover:bg-red-500 hover:text-white"
                            >
                              {deletingWpId === wp.id ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Trash2 className="size-3" />
                              )}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                )}
              </section>
            </>
          ) : null}

          {drawerTab === "video" ? (
            <>
              {!tikhubConfigured ? (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-500/15 p-3.5 text-xs text-amber-100">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
                    <div className="space-y-2">
                      <p className="leading-relaxed">
                        尚未配置 TikHub API Key。哔哩哔哩与抖音需要配置该密钥后才可解析；YouTube 预设与链接可直接播放（配置密钥后可同步更完整的视频详情）。
                      </p>
                      <Button asChild size="sm" variant="outline" className="h-7 border-amber-300/40 bg-amber-400/15 text-amber-50 hover:bg-amber-400/25">
                        <Link href="/settings?tab=security" onClick={onClose}>
                          前往配置 API Key
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              <form onSubmit={handleParseVideo} className="space-y-2.5">
                <label htmlFor="focus-video-url" className="block text-xs font-medium text-white/80">
                  输入哔哩哔哩 / 抖音 / YouTube 链接（支持粘贴抖音完整口令）
                </label>
                <textarea
                  id="focus-video-url"
                  rows={2}
                  value={videoInput}
                  onChange={(e) => setVideoInput(e.target.value)}
                  placeholder="粘贴 B站 BV 链接、抖音分享口令或 YouTube 视频链接…"
                  className="w-full resize-none rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-white/45 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={parsingVideo || !videoInput.trim()}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-semibold text-neutral-950 transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {parsingVideo ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Film className="size-3.5" />
                  )}
                  {parsingVideo ? "正在调用 TikHub 解析…" : "解析并设为背景"}
                </button>
              </form>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-medium text-white/80">
                    系统预设视频（{presets.length}）
                  </h3>
                  {!bilibiliCookieConfigured ? (
                    <Link
                      href="/settings?tab=security"
                      onClick={onClose}
                      className="text-[11px] text-amber-300/90 underline underline-offset-2 hover:text-amber-200"
                    >
                      配 B站 Cookie 解锁高清
                    </Link>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {presets.map((item) => (
                    <VideoRowCard
                      key={item.id}
                      item={item}
                      selected={prefs.backgroundType === "video" && prefs.backgroundId === item.id}
                      loading={loadingVideoId === item.id}
                      deleting={false}
                      onPlay={() => void playVideoItem(item.id)}
                      onRefresh={() => void playVideoItem(item.id, { forceRefresh: true })}
                    />
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-xs font-medium text-white/80">
                  云端解析历史（{history.length}）
                </h3>
                {history.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3.5 py-4 text-center text-xs text-white/55">
                    暂无手动解析历史，在上方输入链接解析后将自动保存在云端。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {history.map((item) => (
                      <VideoRowCard
                        key={item.id}
                        item={item}
                        selected={prefs.backgroundType === "video" && prefs.backgroundId === item.id}
                        loading={loadingVideoId === item.id}
                        deleting={deletingVideoId === item.id}
                        onPlay={() => void playVideoItem(item.id)}
                        onRefresh={() => void playVideoItem(item.id, { forceRefresh: true })}
                        onDelete={() => void handleDeleteVideoHistory(item)}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          ) : null}

          {drawerTab === "visual" ? (
            <div className="space-y-5">
              {/* Widget Scale & Position */}
              <div className="space-y-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-white/90">
                    <Move className="size-3.5 text-white/70" />
                    专注组件大小与位置
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updatePrefs((prev) => ({
                        ...prev,
                        widgetScale: 100,
                        widgetPosX: 50,
                        widgetPosY: 50,
                      }))
                    }
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 text-[11px] text-white/80 hover:bg-white/20"
                  >
                    <RotateCcw className="size-3" />
                    重置居中
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/75">组件缩放比例</span>
                    <span className="font-mono tabular-nums text-white/85">
                      {prefs.widgetScale}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={150}
                    step={5}
                    value={prefs.widgetScale}
                    onChange={(e) =>
                      updatePrefs((prev) => ({ ...prev, widgetScale: Number(e.target.value) }))
                    }
                    aria-label="专注组件缩放比例"
                    className="w-full accent-white"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: "精简 75%", val: 75 },
                      { label: "标准 100%", val: 100 },
                      { label: "放大 125%", val: 125 },
                      { label: "超大 145%", val: 145 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() =>
                          updatePrefs((prev) => ({ ...prev, widgetScale: preset.val }))
                        }
                        className={cn(
                          "h-7 rounded-lg border text-[11px] transition-colors",
                          prefs.widgetScale === preset.val
                            ? "border-white bg-white font-semibold text-neutral-950"
                            : "border-white/15 bg-white/[0.04] text-white/75 hover:bg-white/10",
                        )}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/75">九宫格快捷位置</span>
                    <span className="font-mono text-[11px] tabular-nums text-white/55">
                      {prefs.widgetPosX}% , {prefs.widgetPosY}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {WIDGET_GRID_PRESETS.map((pos) => {
                      const active =
                        Math.abs(prefs.widgetPosX - pos.x) <= 2 &&
                        Math.abs(prefs.widgetPosY - pos.y) <= 2;
                      return (
                        <button
                          key={pos.key}
                          type="button"
                          onClick={() =>
                            updatePrefs((prev) => ({
                              ...prev,
                              widgetPosX: pos.x,
                              widgetPosY: pos.y,
                            }))
                          }
                          className={cn(
                            "h-8 rounded-lg border text-[11px] transition-colors",
                            active
                              ? "border-white bg-white font-semibold text-neutral-950"
                              : "border-white/15 bg-white/[0.04] text-white/75 hover:bg-white/10",
                          )}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-white/50">
                    也可直接在背景画面上按住专注时钟空白处自由拖动到任意位置。
                  </p>
                </div>

                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-white/85">开启专注组件毛玻璃背景</p>
                      <p className="mt-0.5 text-[11px] text-white/50">
                        在浅色风景或明亮视频背景上增加卡片对比度
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.widgetGlass}
                      aria-label="开启专注组件毛玻璃背景"
                      onClick={() =>
                        updatePrefs((prev) => ({ ...prev, widgetGlass: !prev.widgetGlass }))
                      }
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200",
                        prefs.widgetGlass
                          ? "border-white bg-white"
                          : "border-white/25 bg-white/15",
                      )}
                    >
                      <span
                        className={cn(
                          "size-4 rounded-full shadow transition-transform duration-200",
                          prefs.widgetGlass
                            ? "translate-x-5 bg-neutral-950"
                            : "translate-x-0 bg-white",
                        )}
                      />
                    </button>
                  </div>

                  {prefs.widgetGlass ? (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-white/75">毛玻璃背景浓度</span>
                        <span className="font-mono tabular-nums text-white/85">
                          {prefs.widgetGlassOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={80}
                        value={prefs.widgetGlassOpacity}
                        onChange={(e) =>
                          updatePrefs((prev) => ({
                            ...prev,
                            widgetGlassOpacity: Number(e.target.value),
                          }))
                        }
                        aria-label="专注组件毛玻璃背景浓度"
                        className="w-full accent-white"
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Video Fit & Quality */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white/85">视频画面适配</span>
                    <span className="text-[11px] text-white/55">解决竖屏视频裁切放大</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIDEO_FIT_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          updatePrefs((prev) => ({ ...prev, videoFitMode: opt.value }))
                        }
                        className={cn(
                          "rounded-xl border px-2.5 py-2 text-left transition-colors",
                          prefs.videoFitMode === opt.value
                            ? "border-white bg-white text-neutral-950"
                            : "border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/10",
                        )}
                      >
                        <p className="text-[11px] font-semibold leading-tight">{opt.label}</p>
                        <p
                          className={cn(
                            "mt-0.5 text-[10px] leading-tight",
                            prefs.videoFitMode === opt.value ? "text-neutral-700" : "text-white/50",
                          )}
                        >
                          {opt.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                  {isVideoMode && isPortraitVideo && prefs.videoFitMode === "smart" ? (
                    <p className="text-[11px] text-cyan-200/85">
                      已检测到竖屏视频（{mediaSize?.width}×{mediaSize?.height}），自动居中完整显示并开启氛围填边。
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white/85">默认视频清晰度偏好</span>
                    <span className="text-[11px] text-white/55">优先选用匹配或相近画质</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {QUALITY_PREF_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleDefaultQualityChange(opt.value)}
                        className={cn(
                          "h-8 rounded-lg border text-[11px] transition-colors",
                          prefs.preferredQuality === opt.value
                            ? "border-white bg-white font-semibold text-neutral-950"
                            : "border-white/15 bg-white/[0.04] text-white/75 hover:bg-white/10",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {!bilibiliCookieConfigured ? (
                    <p className="text-[11px] leading-relaxed text-amber-200/80">
                      提示：哔哩哔哩免登录接口最高仅返回 480P；如需 720P / 1080P / 4K，请到「
                      <Link
                        href="/settings?tab=security"
                        onClick={onClose}
                        className="underline underline-offset-2 hover:text-amber-100"
                      >
                        设置 → 安全与 API
                      </Link>
                      」填入 B 站 Cookie。
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Audio Volume */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white/85">视频原声音量</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs tabular-nums text-white/75">
                      {prefs.muted || audioBlocked ? "已静音" : `${prefs.volume}%`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (audioBlocked || prefs.muted) {
                          unlockAudioNow();
                        } else {
                          muteAudioNow();
                        }
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 text-[11px] text-white/90 hover:bg-white/20"
                    >
                      {prefs.muted || audioBlocked ? (
                        <VolumeX className="size-3" />
                      ) : (
                        <Volume2 className="size-3" />
                      )}
                      {prefs.muted || audioBlocked ? "取消静音" : "静音"}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={prefs.muted ? 0 : prefs.volume}
                  onChange={(e) => handleVolumeSliderChange(Number(e.target.value))}
                  aria-label="视频原声音量"
                  className="w-full accent-white"
                />
              </div>

              {/* Dimming & Blur */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white/85">背景暗角遮罩浓度</span>
                  <span className="font-mono text-xs tabular-nums text-white/75">
                    {prefs.dimOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={prefs.dimOpacity}
                  onChange={(e) =>
                    updatePrefs((prev) => ({ ...prev, dimOpacity: Number(e.target.value) }))
                  }
                  aria-label="背景暗角遮罩浓度"
                  className="w-full accent-white"
                />

                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-medium text-white/85">背景柔和模糊度</span>
                  <span className="font-mono text-xs tabular-nums text-white/75">
                    {prefs.blurPx}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={prefs.blurPx}
                  onChange={(e) =>
                    updatePrefs((prev) => ({ ...prev, blurPx: Number(e.target.value) }))
                  }
                  aria-label="背景柔和模糊度"
                  className="w-full accent-white"
                />
              </div>
            </div>
          ) : null}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

function VideoRowCard({
  item,
  selected,
  loading,
  deleting,
  onPlay,
  onRefresh,
  onDelete,
}: {
  item: FocusVideoItem;
  selected: boolean;
  loading: boolean;
  deleting: boolean;
  onPlay: () => void;
  onRefresh: () => void;
  onDelete?: () => void;
}) {
  const meta = VIDEO_PLATFORM_META[item.platform];
  const durationLabel = formatDurationCompact(item.durationSec);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-xl border p-2 transition-colors",
        selected
          ? "border-white/55 bg-white/15"
          : "border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]",
      )}
    >
      <button
        type="button"
        disabled={loading}
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-white/10">
          {item.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.coverUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-white/45">
              <Film className="size-4" />
            </div>
          )}
          {loading ? (
            <div className="absolute inset-0 grid place-items-center bg-black/55">
              <Loader2 className="size-4 animate-spin text-white" />
            </div>
          ) : selected ? (
            <div className="absolute inset-0 grid place-items-center bg-black/35">
              <Check className="size-4 text-white" />
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-none",
                meta.badgeClass,
              )}
            >
              {meta.label}
            </span>
            {item.streamQuality ? (
              <span className="shrink-0 font-mono text-[10px] text-white/60">
                {item.streamQuality}
              </span>
            ) : null}
            {durationLabel ? (
              <span className="shrink-0 font-mono text-[10px] text-white/50">
                {durationLabel}
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate text-xs font-medium text-white">{item.title}</p>
          <p className="truncate text-[11px] text-white/55">
            {item.author
              ? item.author
              : item.hasValidStream
                ? "已缓存流地址"
                : "点击按需解析播放"}
          </p>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={loading}
          onClick={onRefresh}
          title="重新调用 TikHub 刷新流地址"
          aria-label={`刷新 ${item.title}`}
          className="grid size-7 place-items-center rounded-lg text-white/65 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-40"
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
        </button>
        {!item.isPreset && onDelete ? (
          <button
            type="button"
            disabled={deleting}
            onClick={onDelete}
            title="删除该解析记录"
            aria-label={`删除 ${item.title}`}
            className="grid size-7 place-items-center rounded-lg text-white/65 transition-colors hover:bg-red-500/80 hover:text-white disabled:opacity-40"
          >
            {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
