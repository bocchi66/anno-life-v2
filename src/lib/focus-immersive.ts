export type FocusVideoPlatform = "bilibili" | "douyin" | "youtube";

export type FocusVideoQualityPref = "auto" | "2160p" | "1080p" | "720p" | "480p" | "360p";

export type FocusVideoFitMode = "smart" | "ambient" | "contain" | "cover";
export type ResolvedVideoFitMode = "ambient" | "contain" | "cover";

export interface FocusVideoQualityOption {
  key: string;
  label: string;
  height: number;
}

export interface FocusWallpaperItem {
  id: string;
  url: string;
  label: string;
  isPreset: boolean;
  createdAt?: string | null;
}

export interface FocusVideoItem {
  id: string;
  presetKey: string | null;
  isPreset: boolean;
  platform: FocusVideoPlatform;
  sourceUrl: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  durationSec: number | null;
  streamQuality: string | null;
  availableQualities: FocusVideoQualityOption[];
  hasValidStream: boolean;
  hasAudioTrack: boolean;
  streamExpiresAt: string | null;
  lastParsedAt: string | null;
  createdAt: string;
}

export interface FocusVideoPlayback {
  id: string;
  platform: FocusVideoPlatform;
  title: string;
  author: string | null;
  coverUrl: string | null;
  streamQuality: string | null;
  qualityKey: string | null;
  availableQualities: FocusVideoQualityOption[];
  proxyVideoUrl: string;
  proxyAudioUrl: string | null;
  directVideoUrl: string | null;
  directAudioUrl: string | null;
  youtubeVideoId: string | null;
  isPortraitHint?: boolean;
  hasAudioTrack: boolean;
  expiresAt: string | null;
}

export interface FocusImmersivePrefs {
  backgroundType: "wallpaper" | "video";
  backgroundId: string;
  dimOpacity: number;
  blurPx: number;
  volume: number;
  muted: boolean;
  preferredQuality: FocusVideoQualityPref;
  widgetScale: number;
  widgetPosX: number;
  widgetPosY: number;
  widgetGlass: boolean;
  widgetGlassOpacity: number;
  videoFitMode: FocusVideoFitMode;
}

export interface FocusImmersiveState {
  prefs: FocusImmersivePrefs;
  wallpapers: FocusWallpaperItem[];
  customWallpaperCount: number;
  maxCustomWallpapers: number;
  presets: FocusVideoItem[];
  history: FocusVideoItem[];
  tikhubConfigured: boolean;
  bilibiliCookieConfigured: boolean;
}

export const FOCUS_MAX_CUSTOM_WALLPAPERS = 6;

export const PRESET_WALLPAPERS: readonly FocusWallpaperItem[] = [
  {
    id: "preset-1",
    url: "/wallpapers/preset-1.jpg",
    label: "静谧山影 · 01",
    isPreset: true,
  },
  {
    id: "preset-2",
    url: "/wallpapers/preset-2.jpg",
    label: "晨光微澜 · 02",
    isPreset: true,
  },
  {
    id: "preset-3",
    url: "/wallpapers/preset-3.jpg",
    label: "暮色松风 · 03",
    isPreset: true,
  },
];

export interface PresetVideoDefinition {
  presetKey: string;
  platform: FocusVideoPlatform;
  sourceUrl: string;
  rawInput: string;
  defaultTitle: string;
  defaultAuthor: string;
  defaultDurationSec: number;
  defaultCoverUrl: string;
}

export const PRESET_VIDEOS: readonly PresetVideoDefinition[] = [
  {
    presetKey: "preset-bili-1",
    platform: "bilibili",
    sourceUrl: "https://www.bilibili.com/video/BV1F14y1T75n/",
    rawInput: "https://www.bilibili.com/video/BV1F14y1T75n/",
    defaultTitle: "「𝕄𝕚𝕟𝕖𝕔𝕣𝕒𝕗𝕥」待在小屋里听雨声白噪音|放松/助眠/环境音/我的世界|",
    defaultAuthor: "咖啡因赫兹",
    defaultDurationSec: 3604,
    defaultCoverUrl: "/wallpapers/covers/preset-bili-1.jpg",
  },
  {
    presetKey: "preset-bili-2",
    platform: "bilibili",
    sourceUrl: "https://www.bilibili.com/video/BV1X3411Q7Aa",
    rawInput: "https://www.bilibili.com/video/BV1X3411Q7Aa",
    defaultTitle: "「𝙋𝙀𝙍𝙎𝙊𝙉𝘼」卢布朗咖啡厅氛围音乐|助眠/自习/环境音/女神异闻录5|",
    defaultAuthor: "咖啡因赫兹",
    defaultDurationSec: 3620,
    defaultCoverUrl: "/wallpapers/covers/preset-bili-2.jpg",
  },
  {
    presetKey: "preset-bili-3",
    platform: "bilibili",
    sourceUrl: "https://www.bilibili.com/video/BV1wt411D7x5/",
    rawInput: "https://www.bilibili.com/video/BV1wt411D7x5/",
    defaultTitle: "「白噪音」来蟹堡王刷作业吗？|Krusty Krab&Spongebob",
    defaultAuthor: "新型咕咕叽",
    defaultDurationSec: 1801,
    defaultCoverUrl: "/wallpapers/covers/preset-bili-3.jpg",
  },
  {
    presetKey: "preset-dy-1",
    platform: "douyin",
    sourceUrl: "https://v.douyin.com/bTxb8Q4oBEQ/",
    rawInput:
      "2.33 SLw:/ :3pm 04/26 O@k.PK 山间流水潺潺 抚平内心浮躁 山泉溪水缓缓奔涌 叮咚流水清冽悦耳 洗去满心烦忧 静享自然安然时光 # 一眠科技 # 一眠白噪音 # 白噪音 # 溪水 # 泉水  https://v.douyin.com/bTxb8Q4oBEQ/ 复制此链接，打开Dou音搜索，直接观看视频！",
    defaultTitle: "山间流水潺潺 抚平内心浮躁 山泉溪水缓缓奔涌",
    defaultAuthor: "一眠白噪音",
    defaultDurationSec: 1800,
    defaultCoverUrl: "/wallpapers/covers/preset-dy-1.webp",
  },
  {
    presetKey: "preset-dy-2",
    platform: "douyin",
    sourceUrl: "https://v.douyin.com/plFidA_h9wo/",
    rawInput:
      "1.05 04/23 Fho:/ :0pm L@w.sE 森林暴风雪小木屋助眠丨在温暖的小屋里安静的入睡丨白噪音ASMR  https://v.douyin.com/plFidA_h9wo/ 复制此链接，打开Dou音搜索，直接观看视频！",
    defaultTitle: "森林暴风雪小木屋助眠丨在温暖的小屋里安静的入睡丨白噪音ASMR",
    defaultAuthor: "家有年糕",
    defaultDurationSec: 3600,
    defaultCoverUrl: "/wallpapers/covers/preset-dy-2.webp",
  },
  {
    presetKey: "preset-yt-1",
    platform: "youtube",
    sourceUrl: "https://www.youtube.com/watch?v=SgEQrUIKJ6Y",
    rawInput: "https://www.youtube.com/watch?v=SgEQrUIKJ6Y",
    defaultTitle: "4K 自然環境音 / 湧き水が流れる川の音 鳥のさえずり birds chirping",
    defaultAuthor: "kazephoto _ 4 K 癒しの自然風景",
    defaultDurationSec: 10800,
    defaultCoverUrl: "/wallpapers/covers/preset-yt-1.jpg",
  },
];

export const QUALITY_PREF_OPTIONS: ReadonlyArray<{
  value: FocusVideoQualityPref;
  label: string;
}> = [
  { value: "auto", label: "自动最高" },
  { value: "1080p", label: "1080P" },
  { value: "720p", label: "720P" },
  { value: "480p", label: "480P" },
  { value: "360p", label: "360P" },
];

export const VIDEO_FIT_MODE_OPTIONS: ReadonlyArray<{
  value: FocusVideoFitMode;
  label: string;
  desc: string;
}> = [
  { value: "smart", label: "智能适配", desc: "横屏铺满 · 竖屏自动氛围填边" },
  { value: "ambient", label: "氛围填边", desc: "完整居中 + 两侧柔光模糊背板" },
  { value: "contain", label: "完整黑边", desc: "完整居中展示，不裁切不填边" },
  { value: "cover", label: "强制铺满", desc: "始终撑满画面（竖屏会裁切）" },
];

export const WIDGET_GRID_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  x: number;
  y: number;
}> = [
  { key: "tl", label: "左上", x: 20, y: 24 },
  { key: "tc", label: "中上", x: 50, y: 24 },
  { key: "tr", label: "右上", x: 80, y: 24 },
  { key: "ml", label: "左中", x: 20, y: 50 },
  { key: "mc", label: "居中", x: 50, y: 50 },
  { key: "mr", label: "右中", x: 80, y: 50 },
  { key: "bl", label: "左下", x: 20, y: 76 },
  { key: "bc", label: "中下", x: 50, y: 76 },
  { key: "br", label: "右下", x: 80, y: 76 },
];

export const VIDEO_PLATFORM_META: Record<
  FocusVideoPlatform,
  { label: string; badgeClass: string }
> = {
  bilibili: {
    label: "哔哩哔哩",
    badgeClass: "border-pink-400/35 bg-pink-500/15 text-pink-300",
  },
  douyin: {
    label: "抖音",
    badgeClass: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
  },
  youtube: {
    label: "YouTube",
    badgeClass: "border-red-400/35 bg-red-500/15 text-red-300",
  },
};

export const DEFAULT_FOCUS_IMMERSIVE_PREFS: FocusImmersivePrefs = {
  backgroundType: "wallpaper",
  backgroundId: "preset-1",
  dimOpacity: 42,
  blurPx: 0,
  volume: 65,
  muted: false,
  preferredQuality: "auto",
  widgetScale: 100,
  widgetPosX: 50,
  widgetPosY: 50,
  widgetGlass: false,
  widgetGlassOpacity: 32,
  videoFitMode: "smart",
};

const VALID_QUALITY_PREFS = new Set<FocusVideoQualityPref>([
  "auto",
  "2160p",
  "1080p",
  "720p",
  "480p",
  "360p",
]);

const VALID_VIDEO_FIT_MODES = new Set<FocusVideoFitMode>([
  "smart",
  "ambient",
  "contain",
  "cover",
]);

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function isAutoplayNotAllowedError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("name" in error)) {
    return false;
  }
  return (error as { name?: unknown }).name === "NotAllowedError";
}

export function resolveUnmuteVolume(
  currentVolume: number,
  lastNonZeroVolume: number,
  fallbackVolume = DEFAULT_FOCUS_IMMERSIVE_PREFS.volume,
): number {
  if (Number.isFinite(currentVolume) && currentVolume > 0) {
    return clampInt(currentVolume, 1, 100, fallbackVolume);
  }
  if (Number.isFinite(lastNonZeroVolume) && lastNonZeroVolume > 0) {
    return clampInt(lastNonZeroVolume, 1, 100, fallbackVolume);
  }
  return clampInt(fallbackVolume, 1, 100, 65);
}

export function computeAudioSyncTarget(
  videoTime: number,
  audioTime: number,
  audioDuration: number,
  thresholdSec = 0.75,
): number | null {
  if (
    !Number.isFinite(videoTime) ||
    !Number.isFinite(audioTime) ||
    !Number.isFinite(audioDuration) ||
    audioDuration <= 0
  ) {
    return null;
  }
  const expected = ((videoTime % audioDuration) + audioDuration) % audioDuration;
  if (Math.abs(expected - audioTime) <= thresholdSec) {
    return null;
  }
  return expected;
}

export function normalizeFocusImmersivePrefs(raw: unknown): FocusImmersivePrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_FOCUS_IMMERSIVE_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  const backgroundType = obj.backgroundType === "video" ? "video" : "wallpaper";
  const backgroundId =
    typeof obj.backgroundId === "string" && obj.backgroundId.trim()
      ? obj.backgroundId.trim().slice(0, 120)
      : DEFAULT_FOCUS_IMMERSIVE_PREFS.backgroundId;
  const preferredQuality =
    typeof obj.preferredQuality === "string" &&
    VALID_QUALITY_PREFS.has(obj.preferredQuality as FocusVideoQualityPref)
      ? (obj.preferredQuality as FocusVideoQualityPref)
      : DEFAULT_FOCUS_IMMERSIVE_PREFS.preferredQuality;
  const videoFitMode =
    typeof obj.videoFitMode === "string" &&
    VALID_VIDEO_FIT_MODES.has(obj.videoFitMode as FocusVideoFitMode)
      ? (obj.videoFitMode as FocusVideoFitMode)
      : DEFAULT_FOCUS_IMMERSIVE_PREFS.videoFitMode;

  return {
    backgroundType,
    backgroundId,
    dimOpacity: clampInt(obj.dimOpacity, 0, 85, DEFAULT_FOCUS_IMMERSIVE_PREFS.dimOpacity),
    blurPx: clampInt(obj.blurPx, 0, 24, DEFAULT_FOCUS_IMMERSIVE_PREFS.blurPx),
    volume: clampInt(obj.volume, 0, 100, DEFAULT_FOCUS_IMMERSIVE_PREFS.volume),
    muted: typeof obj.muted === "boolean" ? obj.muted : DEFAULT_FOCUS_IMMERSIVE_PREFS.muted,
    preferredQuality,
    widgetScale: clampInt(obj.widgetScale, 60, 150, DEFAULT_FOCUS_IMMERSIVE_PREFS.widgetScale),
    widgetPosX: clampInt(obj.widgetPosX, 10, 90, DEFAULT_FOCUS_IMMERSIVE_PREFS.widgetPosX),
    widgetPosY: clampInt(obj.widgetPosY, 14, 86, DEFAULT_FOCUS_IMMERSIVE_PREFS.widgetPosY),
    widgetGlass: typeof obj.widgetGlass === "boolean" ? obj.widgetGlass : DEFAULT_FOCUS_IMMERSIVE_PREFS.widgetGlass,
    widgetGlassOpacity: clampInt(
      obj.widgetGlassOpacity,
      10,
      80,
      DEFAULT_FOCUS_IMMERSIVE_PREFS.widgetGlassOpacity,
    ),
    videoFitMode,
  };
}

export function resolveEffectiveVideoFit(
  fitMode: FocusVideoFitMode,
  mediaWidth: number,
  mediaHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): ResolvedVideoFitMode {
  if (fitMode !== "smart") {
    return fitMode;
  }
  if (mediaWidth <= 0 || mediaHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return "cover";
  }
  const mediaAspect = mediaWidth / mediaHeight;
  const viewportAspect = viewportWidth / viewportHeight;
  const portraitInLandscape = mediaAspect < 0.92 && viewportAspect > 1.08;
  const extremeRatioMismatch = Math.max(viewportAspect / mediaAspect, mediaAspect / viewportAspect) >= 1.65;

  return portraitInLandscape || extremeRatioMismatch ? "ambient" : "cover";
}

export function extractYouTubeVideoId(
  canonicalKey?: string | null,
  sourceUrl?: string | null,
): string | null {
  if (canonicalKey) {
    const match = /^youtube:([A-Za-z0-9_-]{11})$/.exec(canonicalKey.trim());
    if (match) return match[1];
  }
  if (sourceUrl) {
    try {
      const parsed = parseVideoSourceInput(sourceUrl);
      if (parsed.platform === "youtube" && parsed.videoId) {
        return parsed.videoId;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function computeEmbedBoxSize(
  fitMode: ResolvedVideoFitMode,
  mediaWidth: number,
  mediaHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): { width: number; height: number } {
  const vw = Math.max(1, Math.round(viewportWidth));
  const vh = Math.max(1, Math.round(viewportHeight));
  const mediaAspect =
    mediaWidth > 0 && mediaHeight > 0 ? mediaWidth / mediaHeight : 16 / 9;
  const viewportAspect = vw / vh;

  if (fitMode === "cover") {
    if (viewportAspect > mediaAspect) {
      return {
        width: vw + 2,
        height: Math.ceil(vw / mediaAspect) + 2,
      };
    }
    return {
      width: Math.ceil(vh * mediaAspect) + 2,
      height: vh + 2,
    };
  }

  if (viewportAspect > mediaAspect) {
    return {
      width: Math.floor(vh * mediaAspect),
      height: vh,
    };
  }
  return {
    width: vw,
    height: Math.floor(vw / mediaAspect),
  };
}

function parseQualityTargetHeight(pref: string): number | null {
  const lower = pref.trim().toLowerCase();
  if (!lower || lower === "auto") return null;
  if (lower === "4k") return 2160;
  const match = /(\d{3,4})/.exec(lower);
  return match ? Number(match[1]) : null;
}

export function selectQualityVariant<T extends { key: string; height: number }>(
  variants: readonly T[],
  requestedOrPref?: string | null,
): T | null {
  if (!variants.length) return null;
  const sorted = variants.slice().sort((a, b) => b.height - a.height);
  const req = requestedOrPref?.trim().toLowerCase();

  if (!req || req === "auto") {
    return sorted[0];
  }

  const exact = sorted.find((v) => v.key.toLowerCase() === req);
  if (exact) return exact;

  const targetHeight = parseQualityTargetHeight(req);
  if (targetHeight !== null) {
    const atOrBelow = sorted.find((v) => v.height <= targetHeight);
    if (atOrBelow) return atOrBelow;
    return sorted[sorted.length - 1];
  }

  return sorted[0];
}

export function parseFocusImmersivePrefs(raw: unknown): FocusImmersivePrefs {
  if (raw === null || raw === undefined || raw === "") {
    return { ...DEFAULT_FOCUS_IMMERSIVE_PREFS };
  }
  if (typeof raw === "string") {
    try {
      return normalizeFocusImmersivePrefs(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_FOCUS_IMMERSIVE_PREFS };
    }
  }
  return normalizeFocusImmersivePrefs(raw);
}

export function serializeFocusImmersivePrefs(prefs: FocusImmersivePrefs): string {
  return JSON.stringify(normalizeFocusImmersivePrefs(prefs));
}

export interface ParsedVideoSourceInput {
  platform: FocusVideoPlatform;
  sourceUrl: string;
  videoId: string | null;
  shareUrl: string | null;
  canonicalKey: string;
  needsShortUrlResolve: boolean;
}

const URL_EXTRACT_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i;
const TRAILING_PUNCT_RE = /[),.;:!?'""'\]\}）】，。！？；：]+$/;
const BVID_RE = /(BV[0-9A-Za-z]{10})/;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function extractFirstHttpUrl(rawInput: string): string | null {
  const match = URL_EXTRACT_RE.exec(rawInput);
  if (!match) return null;
  return match[0].replace(TRAILING_PUNCT_RE, "");
}

export function parseVideoSourceInput(rawInput: string): ParsedVideoSourceInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("请输入哔哩哔哩、抖音或 YouTube 视频链接 / 分享口令");
  }

  // Support bare BV ID convenience
  if (/^BV[0-9A-Za-z]{10}$/.test(trimmed)) {
    return {
      platform: "bilibili",
      sourceUrl: `https://www.bilibili.com/video/${trimmed}/`,
      videoId: trimmed,
      shareUrl: null,
      canonicalKey: `bilibili:${trimmed}`,
      needsShortUrlResolve: false,
    };
  }

  const extracted = extractFirstHttpUrl(trimmed);
  if (!extracted) {
    throw new Error("未在输入中识别到有效的 http/https 视频链接");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(extracted);
  } catch {
    throw new Error("视频链接格式无效");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("仅支持 http/https 协议的视频链接");
  }

  const host = parsedUrl.hostname.toLowerCase();

  // 1. Bilibili
  if (
    host === "bilibili.com" ||
    host.endsWith(".bilibili.com") ||
    host === "b23.tv" ||
    host === "bili2233.cn"
  ) {
    const bvMatch = BVID_RE.exec(parsedUrl.pathname) ?? BVID_RE.exec(parsedUrl.search);
    if (bvMatch) {
      const bvid = bvMatch[1];
      return {
        platform: "bilibili",
        sourceUrl: `https://www.bilibili.com/video/${bvid}/`,
        videoId: bvid,
        shareUrl: null,
        canonicalKey: `bilibili:${bvid}`,
        needsShortUrlResolve: false,
      };
    }
    if (host === "b23.tv" || host === "bili2233.cn") {
      const shortUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
      return {
        platform: "bilibili",
        sourceUrl: shortUrl,
        videoId: null,
        shareUrl: shortUrl,
        canonicalKey: `bilibili:short:${shortUrl}`,
        needsShortUrlResolve: true,
      };
    }
    throw new Error("暂仅支持包含 BV 号的哔哩哔哩视频链接或 b23.tv 短链");
  }

  // 2. Douyin
  if (
    host === "v.douyin.com" ||
    host === "douyin.com" ||
    host.endsWith(".douyin.com") ||
    host === "iesdouyin.com" ||
    host.endsWith(".iesdouyin.com")
  ) {
    if (host === "v.douyin.com") {
      const code = parsedUrl.pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
      if (!code) {
        throw new Error("抖音短链接缺少视频标识");
      }
      const normalizedShare = `https://v.douyin.com/${code}/`;
      return {
        platform: "douyin",
        sourceUrl: normalizedShare,
        videoId: null,
        shareUrl: normalizedShare,
        canonicalKey: `douyin:share:${code}`,
        needsShortUrlResolve: false,
      };
    }

    const awemeMatch =
      /\/(?:video|note|share\/video)\/(\d+)/.exec(parsedUrl.pathname) ??
      (/^\d+$/.test(parsedUrl.searchParams.get("modal_id") ?? "")
        ? [parsedUrl.searchParams.get("modal_id") ?? "", parsedUrl.searchParams.get("modal_id") ?? ""]
        : null) ??
      (/^\d+$/.test(parsedUrl.searchParams.get("aweme_id") ?? "")
        ? [parsedUrl.searchParams.get("aweme_id") ?? "", parsedUrl.searchParams.get("aweme_id") ?? ""]
        : null);

    if (awemeMatch?.[1]) {
      const awemeId = awemeMatch[1];
      return {
        platform: "douyin",
        sourceUrl: `https://www.douyin.com/video/${awemeId}`,
        videoId: awemeId,
        shareUrl: extracted,
        canonicalKey: `douyin:aweme:${awemeId}`,
        needsShortUrlResolve: false,
      };
    }

    return {
      platform: "douyin",
      sourceUrl: extracted,
      videoId: null,
      shareUrl: extracted,
      canonicalKey: `douyin:url:${parsedUrl.origin}${parsedUrl.pathname}`,
      needsShortUrlResolve: false,
    };
  }

  // 3. YouTube
  if (
    host === "youtu.be" ||
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com")
  ) {
    let videoId: string | null = null;
    if (host === "youtu.be") {
      const seg = parsedUrl.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
      if (YT_ID_RE.test(seg)) videoId = seg;
    } else {
      const vParam = parsedUrl.searchParams.get("v") ?? "";
      if (YT_ID_RE.test(vParam)) {
        videoId = vParam;
      } else {
        const pathMatch = /^\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/.exec(
          parsedUrl.pathname,
        );
        if (pathMatch) videoId = pathMatch[1];
      }
    }

    if (!videoId) {
      throw new Error("未在 YouTube 链接中识别到 11 位视频 ID");
    }

    return {
      platform: "youtube",
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      shareUrl: null,
      canonicalKey: `youtube:${videoId}`,
      needsShortUrlResolve: false,
    };
  }

  throw new Error("目前仅支持哔哩哔哩、抖音和 YouTube 视频链接");
}

export function isStreamCacheFresh(
  hasVideoUrl: boolean,
  expiresAt: Date | string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!hasVideoUrl) return false;
  if (!expiresAt) return true;
  const expMs = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return false;
  // Refresh when less than 5 minutes remain before expiry
  return expMs - nowMs > 5 * 60 * 1000;
}

export function formatDurationCompact(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "";
  const safe = Math.floor(seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
