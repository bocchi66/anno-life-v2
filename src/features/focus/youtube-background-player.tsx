"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  computeEmbedBoxSize,
  type FocusVideoQualityOption,
  type ResolvedVideoFitMode,
} from "@/lib/focus-immersive";
import { cn } from "@/lib/utils";

export interface YouTubeBackgroundHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (volume: number, muted: boolean) => void;
  unmuteAndPlay: (volume: number, ensurePlay?: boolean) => void;
  setQuality: (level: string) => void;
}

export interface YouTubeBackgroundPlayerProps {
  videoId: string;
  volume: number;
  muted: boolean;
  resolvedFit: ResolvedVideoFitMode;
  mediaWidth: number;
  mediaHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  ready: boolean;
  onVideoReady: () => void;
  onPausedChange: (paused: boolean) => void;
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onAudioBlockedChange: (blocked: boolean) => void;
  onQualityInfo?: (
    currentKey: string | null,
    currentLabel: string | null,
    available: FocusVideoQualityOption[],
  ) => void;
  onError: (message: string) => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  isMuted?: () => boolean;
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  getAvailableQualityLevels?: () => string[];
  getIframe?: () => HTMLIFrameElement | null;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onPlaybackQualityChange?: (event: { target: YTPlayerInstance; data: string }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_QUALITY_MAP: Record<string, { label: string; height: number }> = {
  highres: { label: "4K+", height: 4320 },
  hd2160: { label: "4K", height: 2160 },
  hd1440: { label: "1440P", height: 1440 },
  hd1080: { label: "1080P", height: 1080 },
  hd720: { label: "720P", height: 720 },
  large: { label: "480P", height: 480 },
  medium: { label: "360P", height: 360 },
  small: { label: "240P", height: 240 },
  tiny: { label: "144P", height: 144 },
};

function mapYouTubeQualities(levels: string[] | undefined): FocusVideoQualityOption[] {
  if (!Array.isArray(levels) || levels.length === 0) return [];
  const options: FocusVideoQualityOption[] = [];
  for (const level of levels) {
    if (!level || level === "auto") continue;
    const mapped = YT_QUALITY_MAP[level];
    if (mapped) {
      options.push({
        key: level,
        label: mapped.label,
        height: mapped.height,
      });
    }
  }
  return options.sort((a, b) => b.height - a.height);
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("仅浏览器环境支持 YouTube 播放器"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      ytApiPromise = null;
      reject(new Error("无法加载 YouTube 播放器，请确认当前浏览器网络可访问 YouTube"));
    }, 12_000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === "function") {
        try {
          prevReady();
        } catch {
          // ignore previous listener errors
        }
      }
      if (settled) return;
      if (window.YT?.Player) {
        settled = true;
        window.clearTimeout(timer);
        resolve(window.YT);
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        ytApiPromise = null;
        reject(new Error("无法加载 YouTube 播放器，请确认当前浏览器网络可访问 YouTube"));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export const YouTubeBackgroundPlayer = forwardRef<
  YouTubeBackgroundHandle,
  YouTubeBackgroundPlayerProps
>(function YouTubeBackgroundPlayer(
  {
    videoId,
    volume,
    muted,
    resolvedFit,
    mediaWidth,
    mediaHeight,
    viewportWidth,
    viewportHeight,
    ready,
    onVideoReady,
    onPausedChange,
    onTimeUpdate,
    onAudioBlockedChange,
    onQualityInfo,
    onError,
  },
  ref,
) {
  const hostWrapperRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const autoplayFallbackTimerRef = useRef<number | null>(null);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const callbacksRef = useRef({
    onVideoReady,
    onPausedChange,
    onTimeUpdate,
    onAudioBlockedChange,
    onQualityInfo,
    onError,
  });

  volumeRef.current = volume;
  mutedRef.current = muted;
  callbacksRef.current = {
    onVideoReady,
    onPausedChange,
    onTimeUpdate,
    onAudioBlockedChange,
    onQualityInfo,
    onError,
  };

  const clearAutoplayFallbackTimer = () => {
    if (autoplayFallbackTimerRef.current !== null) {
      window.clearTimeout(autoplayFallbackTimerRef.current);
      autoplayFallbackTimerRef.current = null;
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      play() {
        clearAutoplayFallbackTimer();
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        const safeVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));
        player.setVolume?.(safeVol);
        if (mutedRef.current) {
          player.mute?.();
        } else {
          player.unMute?.();
        }
        player.playVideo?.();
      },
      pause() {
        clearAutoplayFallbackTimer();
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        player.pauseVideo?.();
      },
      seekTo(seconds: number) {
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        player.seekTo?.(Math.max(0, seconds), true);
      },
      setVolume(nextVolume: number, nextMuted: boolean) {
        const safeVol = Math.max(0, Math.min(100, Math.round(nextVolume)));
        volumeRef.current = safeVol;
        mutedRef.current = nextMuted;
        clearAutoplayFallbackTimer();
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        player.setVolume?.(safeVol);
        if (nextMuted) {
          player.mute?.();
        } else {
          player.unMute?.();
        }
      },
      unmuteAndPlay(nextVolume: number, ensurePlay = true) {
        const safeVol = Math.max(0, Math.min(100, Math.round(nextVolume)));
        volumeRef.current = safeVol;
        mutedRef.current = false;
        clearAutoplayFallbackTimer();
        callbacksRef.current.onAudioBlockedChange(false);
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        player.unMute?.();
        player.setVolume?.(safeVol);
        if (ensurePlay) {
          player.playVideo?.();
        }
      },
      setQuality(level: string) {
        const player = playerRef.current;
        if (!player || !playerReadyRef.current) return;
        if (typeof player.setPlaybackQuality === "function") {
          player.setPlaybackQuality(level);
        }
      },
    }),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | null = null;
    let player: YTPlayerInstance | null = null;
    playerReadyRef.current = false;
    clearAutoplayFallbackTimer();
    const container = hostWrapperRef.current;
    if (!container) return;

    container.replaceChildren();
    const mountEl = document.createElement("div");
    mountEl.style.width = "100%";
    mountEl.style.height = "100%";
    container.appendChild(mountEl);

    const emitQualitySnapshot = (target: YTPlayerInstance, overrideKey?: string) => {
      const currentKey =
        overrideKey ??
        (typeof target.getPlaybackQuality === "function"
          ? target.getPlaybackQuality() || null
          : null);
      const available = mapYouTubeQualities(
        typeof target.getAvailableQualityLevels === "function"
          ? target.getAvailableQualityLevels()
          : undefined,
      );
      const mappedLabel =
        currentKey && YT_QUALITY_MAP[currentKey]
          ? YT_QUALITY_MAP[currentKey].label
          : currentKey === "auto" || !currentKey
            ? "自动"
            : currentKey;
      callbacksRef.current.onQualityInfo?.(currentKey, mappedLabel, available);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(mountEl, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            loop: 1,
            playlist: videoId,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: ({ target }) => {
              if (cancelled) return;
              playerReadyRef.current = true;
              const iframe = typeof target.getIframe === "function" ? target.getIframe() : null;
              if (iframe) {
                // Prevent YouTube Error 153 ("Video player configuration error") on embedded playback
                iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
                iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
                iframe.style.width = "100%";
                iframe.style.height = "100%";
                iframe.style.border = "0";
              }

              const safeVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));
              target.setVolume?.(safeVol);
              if (mutedRef.current) {
                target.mute?.();
              } else {
                target.unMute?.();
              }
              target.playVideo?.();

              if (!mutedRef.current) {
                clearAutoplayFallbackTimer();
                autoplayFallbackTimerRef.current = window.setTimeout(() => {
                  autoplayFallbackTimerRef.current = null;
                  if (cancelled || mutedRef.current) return;
                  try {
                    const state = target.getPlayerState?.();
                    if (state === -1 || state === 5) {
                      target.mute?.();
                      target.playVideo?.();
                      callbacksRef.current.onAudioBlockedChange(true);
                    }
                  } catch {
                    // ignore transient iframe errors
                  }
                }, 2200);
              }
            },
            onStateChange: ({ target, data }) => {
              if (cancelled) return;
              if (data === 1 || data === 3) {
                clearAutoplayFallbackTimer();
              }
              if (data === 1) {
                if (
                  !mutedRef.current &&
                  (typeof target.isMuted !== "function" || !target.isMuted())
                ) {
                  callbacksRef.current.onAudioBlockedChange(false);
                }
                callbacksRef.current.onVideoReady();
                callbacksRef.current.onPausedChange(false);
                const ct = target.getCurrentTime();
                const dur = target.getDuration();
                if (Number.isFinite(ct) && Number.isFinite(dur) && dur > 0) {
                  callbacksRef.current.onTimeUpdate(ct, dur);
                }
                emitQualitySnapshot(target);
              } else if (data === 2) {
                callbacksRef.current.onPausedChange(true);
              } else if (data === 0) {
                target.seekTo(0, true);
                target.playVideo();
              }
            },
            onPlaybackQualityChange: ({ target, data }) => {
              if (cancelled) return;
              emitQualitySnapshot(target, data);
            },
            onError: ({ data }) => {
              if (cancelled) return;
              let msg = "YouTube 播放器加载失败，请确认网络可访问 YouTube";
              if (data === 101 || data === 150) {
                msg = "该 YouTube 视频作者禁止嵌入播放，请更换其他视频链接";
              } else if (data === 100) {
                msg = "未找到该 YouTube 视频（可能已删除或设为私密）";
              } else if (data === 2) {
                msg = "YouTube 视频 ID 无效";
              } else if (data === 5) {
                msg = "当前浏览器无法播放该 YouTube 视频格式";
              }
              callbacksRef.current.onError(msg);
            },
          },
        });
        playerRef.current = player;

        pollTimer = window.setInterval(() => {
          if (cancelled || !playerRef.current) return;
          try {
            const state = playerRef.current.getPlayerState();
            if (state === 1 || state === 2 || state === 3) {
              const ct = playerRef.current.getCurrentTime();
              const dur = playerRef.current.getDuration();
              if (Number.isFinite(ct) && Number.isFinite(dur) && dur > 0) {
                callbacksRef.current.onTimeUpdate(ct, dur);
              }
            }
          } catch {
            // ignore before player is fully initialized
          }
        }, 250);
      })
      .catch((err) => {
        if (cancelled) return;
        callbacksRef.current.onError(
          err instanceof Error
            ? err.message
            : "无法加载 YouTube 播放器，请确认当前浏览器网络可访问 YouTube",
        );
      });

    return () => {
      cancelled = true;
      playerReadyRef.current = false;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      clearAutoplayFallbackTimer();
      playerRef.current = null;
      if (player) {
        try {
          player.destroy();
        } catch {
          // ignore cleanup error
        }
      }
      container.replaceChildren();
    };
  }, [videoId]);

  const boxSize = computeEmbedBoxSize(
    resolvedFit,
    mediaWidth,
    mediaHeight,
    viewportWidth,
    viewportHeight,
  );

  return (
    <div
      ref={hostWrapperRef}
      style={{
        width: `${boxSize.width}px`,
        height: `${boxSize.height}px`,
      }}
      className={cn(
        "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden transition-opacity duration-500",
        resolvedFit === "ambient" && "drop-shadow-[0_0_48px_rgba(0,0,0,0.65)]",
        ready ? "opacity-100" : "opacity-0",
      )}
    />
  );
});
