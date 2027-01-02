import { createHash } from "node:crypto";
import type { FocusVideoStreamVariant } from "@/db/schema";
import { fetchJson, ProviderError, providerFetch } from "@/providers/http";
import {
  parseVideoSourceInput,
  selectQualityVariant,
  type FocusVideoPlatform,
} from "@/lib/focus-immersive";

const TIKHUB_BASE_URL = "https://api.tikhub.io";
const TIKHUB_TIMEOUT_MS = 22_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

export class TikHubError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface TikHubConnectionInfo {
  ok: true;
  apiKeyName: string | null;
  email: string | null;
  balance: number | null;
  isActive: boolean;
}

export interface BilibiliCookieInfo {
  ok: true;
  uname: string | null;
  isVip: boolean;
  vipLabel: string | null;
}

export function normalizeBilibiliCookie(raw: string): string {
  let cleaned = raw.trim().replace(/^["']|["']$/g, "").trim();
  if (!cleaned) return "";
  cleaned = cleaned.replace(/^cookie:\s*/i, "").replace(/[\r\n]+/g, "; ").trim();
  if (!cleaned) return "";
  if (!cleaned.includes("=")) {
    return `SESSDATA=${cleaned}`;
  }
  return cleaned;
}

const WBI_MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

let cachedWbiKeys: { mixinKey: string; fetchedAt: number } | null = null;
let cachedBuvid: { b3: string; b4?: string; fetchedAt: number } | null = null;

export function mergeBilibiliCookieWithBuvid(
  normalizedCookie: string,
  buvid: { b3: string; b4?: string } | null,
): string {
  if (!buvid?.b3) {
    return normalizedCookie;
  }
  if (/(?:^|;\s*)buvid3=/i.test(normalizedCookie)) {
    return normalizedCookie;
  }
  const parts: string[] = [];
  const trimmed = normalizedCookie.trim().replace(/;+\s*$/, "");
  if (trimmed) {
    parts.push(trimmed);
  }
  parts.push(`buvid3=${buvid.b3}`);
  if (buvid.b4?.trim()) {
    parts.push(`buvid4=${buvid.b4.trim()}`);
  }
  return parts.join("; ");
}

async function getBilibiliBuvid(): Promise<{ b3: string; b4?: string } | null> {
  if (cachedBuvid && Date.now() - cachedBuvid.fetchedAt < 60 * 60_000) {
    return { b3: cachedBuvid.b3, b4: cachedBuvid.b4 };
  }
  try {
    const res = await fetchJson<{
      code?: number;
      data?: { b_3?: string; b_4?: string };
    }>("https://api.bilibili.com/x/frontend/finger/spi", {
      method: "GET",
      headers: {
        "user-agent": BROWSER_UA,
        referer: "https://www.bilibili.com/",
      },
      timeoutMs: 6_000,
      retries: 0,
      provider: "bilibili",
    });
    const b3 = res.data?.b_3?.trim();
    if (res.code === 0 && b3) {
      const b4 = res.data?.b_4?.trim() || undefined;
      cachedBuvid = { b3, b4, fetchedAt: Date.now() };
      return { b3, b4 };
    }
  } catch {
    // Ignore spi errors and proceed with user-provided cookie only
  }
  return null;
}

function extractWbiKey(url: string | undefined): string {
  if (!url) return "";
  const file = url.slice(url.lastIndexOf("/") + 1);
  const dot = file.indexOf(".");
  return dot > 0 ? file.slice(0, dot) : file;
}

function computeMixinKey(imgKey: string, subKey: string): string {
  const orig = `${imgKey}${subKey}`;
  let out = "";
  for (const idx of WBI_MIXIN_KEY_ENC_TAB) {
    if (idx < orig.length) out += orig[idx];
  }
  return out.slice(0, 32);
}

async function fetchBilibiliNav(cookie?: string): Promise<{
  isLogin?: boolean;
  uname?: string;
  vipStatus?: number;
  vip?: { label?: { text?: string } };
  wbi_img?: { img_url?: string; sub_url?: string };
}> {
  const res = await fetchJson<{
    code?: number;
    data?: {
      isLogin?: boolean;
      uname?: string;
      vipStatus?: number;
      vip?: { label?: { text?: string } };
      wbi_img?: { img_url?: string; sub_url?: string };
    };
  }>("https://api.bilibili.com/x/web-interface/nav", {
    method: "GET",
    headers: {
      "user-agent": BROWSER_UA,
      referer: "https://www.bilibili.com/",
      ...(cookie ? { cookie } : {}),
    },
    timeoutMs: 10_000,
    retries: 1,
    provider: "bilibili",
  });
  return res.data ?? {};
}

async function getBilibiliWbiMixinKey(): Promise<string> {
  if (cachedWbiKeys && Date.now() - cachedWbiKeys.fetchedAt < 10 * 60_000) {
    return cachedWbiKeys.mixinKey;
  }
  const nav = await fetchBilibiliNav();
  const imgKey = extractWbiKey(nav.wbi_img?.img_url);
  const subKey = extractWbiKey(nav.wbi_img?.sub_url);
  if (!imgKey || !subKey) {
    throw new TikHubError("BILIBILI_WBI_FAILED", "获取 B 站 WBI 签名密钥失败", 502);
  }
  const mixinKey = computeMixinKey(imgKey, subKey);
  cachedWbiKeys = { mixinKey, fetchedAt: Date.now() };
  return mixinKey;
}

function signBilibiliWbiQuery(params: Record<string, string | number>, mixinKey: string): string {
  const wts = Math.floor(Date.now() / 1000);
  const fullParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    fullParams[k] = String(v).replace(/[!'()*]/g, "");
  }
  fullParams.wts = String(wts);

  const query = Object.keys(fullParams)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(fullParams[key])}`)
    .join("&");

  const wRid = createHash("md5").update(`${query}${mixinKey}`).digest("hex");
  return `${query}&w_rid=${wRid}`;
}

export async function verifyBilibiliCookie(rawCookie: string): Promise<BilibiliCookieInfo> {
  const normalized = normalizeBilibiliCookie(rawCookie);
  if (!normalized) {
    throw new TikHubError("BILIBILI_COOKIE_MISSING", "请先输入或保存 B 站 Cookie", 400);
  }
  const nav = await fetchBilibiliNav(normalized);
  if (!nav.isLogin) {
    throw new TikHubError(
      "BILIBILI_COOKIE_INVALID",
      "B 站 Cookie 无效或已过期（未登录状态），请重新复制 SESSDATA",
      401,
    );
  }
  const isVip = Boolean(nav.vipStatus === 1);
  return {
    ok: true,
    uname: nav.uname?.trim() || null,
    isVip,
    vipLabel: nav.vip?.label?.text?.trim() || null,
  };
}

export interface ResolvedVideoMetadata {
  platform: FocusVideoPlatform;
  canonicalKey: string;
  sourceUrl: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  durationSec: number | null;
  videoStreamUrl: string;
  audioStreamUrl: string | null;
  streamVariants: FocusVideoStreamVariant[];
  streamQuality: string | null;
  streamExpiresAt: Date;
}

export interface TikHubResolveOptions {
  bilibiliCookie?: string | null;
  preferredQuality?: string | null;
}

const ALLOWED_MEDIA_HOST_SUFFIXES: Record<FocusVideoPlatform, readonly string[]> = {
  bilibili: [
    "bilivideo.com",
    "bilivideo.cn",
    "bilivideo.net",
    "acgvideo.com",
    "hdslb.com",
    "akamaized.net",
  ],
  douyin: [
    "zjcdn.com",
    "douyinvod.com",
    "bytecdn.cn",
    "ibytedtos.com",
    "snssdk.com",
    "amemv.com",
    "bytedance.com",
    "byteimg.com",
    "douyinpic.com",
    "douyincdn.com",
  ],
  youtube: ["googlevideo.com", "youtube.com", "ytimg.com"],
};

export function isPrivateOrReservedIp(ip: string): boolean {
  let lower = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const zoneIdx = lower.indexOf("%");
  if (zoneIdx >= 0) lower = lower.slice(0, zoneIdx);
  if (!lower) return true;

  if (lower.startsWith("::ffff:")) {
    const mapped = lower.slice("::ffff:".length);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped)) {
      lower = mapped;
    } else if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(mapped)) {
      const [hi, lo] = mapped.split(":").map((h) => parseInt(h, 16));
      lower = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }

  const v4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (v4Match) {
    const octets = [
      Number(v4Match[1]),
      Number(v4Match[2]),
      Number(v4Match[3]),
      Number(v4Match[4]),
    ];
    if (octets.some((n) => n < 0 || n > 255)) return true;
    const [a, b, c] = octets;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    return false;
  }

  if (!lower.includes(":")) return true;
  if (
    lower === "::" ||
    lower === "::1" ||
    lower === "0:0:0:0:0:0:0:0" ||
    lower === "0:0:0:0:0:0:0:1"
  ) {
    return true;
  }
  const firstHextet = lower.startsWith("::") ? "0" : lower.split(":")[0];
  const firstWord = parseInt(firstHextet || "0", 16);
  if (Number.isNaN(firstWord)) return true;
  if ((firstWord & 0xfe00) === 0xfc00) return true;
  if ((firstWord & 0xffc0) === 0xfe80) return true;
  if ((firstWord & 0xff00) === 0xff00) return true;
  return false;
}

export function resolveSafeMediaContentType(
  upstreamContentType: string | null | undefined,
  track: "video" | "audio",
): string {
  const fallback = track === "audio" ? "audio/mp4" : "video/mp4";
  if (!upstreamContentType || typeof upstreamContentType !== "string") {
    return fallback;
  }
  const baseMime = upstreamContentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (track === "video" && baseMime.startsWith("video/")) {
    return upstreamContentType.trim();
  }
  if (track === "audio" && baseMime.startsWith("audio/")) {
    return upstreamContentType.trim();
  }
  return fallback;
}

function isPrivateOrLiteralIpHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (!lower || lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) {
    return true;
  }
  if (lower.includes(":") || lower.startsWith("[")) {
    return true;
  }
  return false;
}

function hostMatchesSuffix(hostname: string, suffixes: readonly string[]): boolean {
  const lower = hostname.toLowerCase();
  return suffixes.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

export function isAllowedMediaProxyUrl(rawUrl: string, platform: FocusVideoPlatform): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const hostname = u.hostname.toLowerCase();
    if (isPrivateOrLiteralIpHost(hostname)) return false;
    return hostMatchesSuffix(hostname, ALLOWED_MEDIA_HOST_SUFFIXES[platform] ?? []);
  } catch {
    return false;
  }
}

export function getMediaProxyHeaders(platform: FocusVideoPlatform): Record<string, string> {
  if (platform === "bilibili") {
    return {
      "user-agent": BROWSER_UA,
      referer: "https://www.bilibili.com/",
      origin: "https://www.bilibili.com",
    };
  }
  if (platform === "douyin") {
    return {
      "user-agent": BROWSER_UA,
      referer: "https://www.douyin.com/",
    };
  }
  return {
    "user-agent": BROWSER_UA,
  };
}

function upgradeHttps(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`;
  }
  return trimmed;
}

async function tikhubRequest<T>(
  pathWithQuery: string,
  apiKey: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new TikHubError("TIKHUB_KEY_MISSING", "请先在「设置 → 安全与 API」配置 TikHub API Key", 400);
  }
  try {
    const method = init.method ?? "GET";
    const res = await fetchJson<{ code?: number; message?: string; message_zh?: string; data?: T } & Record<string, unknown>>(
      `${TIKHUB_BASE_URL}${pathWithQuery}`,
      {
        method,
        headers: {
          authorization: `Bearer ${trimmedKey}`,
          accept: "application/json",
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        timeoutMs: TIKHUB_TIMEOUT_MS,
        retries: 1,
        provider: "tikhub",
      },
    );

    if (typeof res.code === "number" && res.code !== 200) {
      throw new TikHubError(
        "TIKHUB_UPSTREAM_ERROR",
        res.message_zh || res.message || `TikHub 接口返回异常码 ${res.code}`,
        res.code >= 400 && res.code < 600 ? res.code : 502,
      );
    }
    return res as unknown as T;
  } catch (error) {
    if (error instanceof TikHubError) throw error;
    if (error instanceof ProviderError) {
      if (error.status === 401 || error.status === 403) {
        throw new TikHubError(
          "TIKHUB_AUTH_FAILED",
          "TikHub API Key 无效、已过期或权限不足，请在「设置 → 安全与 API」检查",
          401,
        );
      }
      if (error.status === 402) {
        throw new TikHubError("TIKHUB_QUOTA_EXCEEDED", "TikHub 账户余额不足，请充值后再试", 402);
      }
      throw new TikHubError("TIKHUB_REQUEST_FAILED", error.message, error.status ?? 502);
    }
    throw new TikHubError(
      "TIKHUB_REQUEST_FAILED",
      error instanceof Error ? error.message : "调用 TikHub API 失败",
      502,
    );
  }
}

async function tikhubGet<T>(pathWithQuery: string, apiKey: string): Promise<T> {
  return tikhubRequest<T>(pathWithQuery, apiKey, { method: "GET" });
}

export async function testTikHubConnection(apiKey: string): Promise<TikHubConnectionInfo> {
  const res = await tikhubGet<{
    code?: number;
    api_key_data?: { api_key_name?: string; api_key_status?: number };
    user_data?: { email?: string; balance?: number; is_active?: boolean };
  }>("/api/v1/tikhub/user/get_user_info", apiKey);

  return {
    ok: true,
    apiKeyName: res.api_key_data?.api_key_name ?? null,
    email: res.user_data?.email ?? null,
    balance: typeof res.user_data?.balance === "number" ? res.user_data.balance : null,
    isActive: Boolean(res.user_data?.is_active ?? res.api_key_data?.api_key_status === 1),
  };
}

async function resolveBilibiliShortUrl(shortUrl: string): Promise<string> {
  const initial = new URL(shortUrl);
  if (isPrivateOrLiteralIpHost(initial.hostname)) {
    throw new TikHubError("VALIDATION_ERROR", "非法的短链域名", 400);
  }

  let current = shortUrl;
  for (let hop = 0; hop < 4; hop += 1) {
    const res = await providerFetch(current, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": BROWSER_UA },
      signal: AbortSignal.timeout(10_000),
    });
    const loc = res.headers.get("location");
    if (!loc) break;
    const nextUrl = new URL(loc, current);
    if (isPrivateOrLiteralIpHost(nextUrl.hostname)) {
      throw new TikHubError("VALIDATION_ERROR", "短链跳转目标非法", 400);
    }
    current = nextUrl.toString();
    if (/BV[0-9A-Za-z]{10}/.test(current)) {
      return current;
    }
  }
  return current;
}

export function parseBilibiliExpiry(url: string): Date {
  try {
    const parsed = new URL(url);
    for (const paramKey of ["deadline", "e"] as const) {
      const raw = parsed.searchParams.get(paramKey);
      if (raw && /^\d+$/.test(raw)) {
        const expSec = Number(raw);
        if (Number.isFinite(expSec) && expSec > 1_700_000_000) {
          return new Date(Math.max(Date.now() + 10 * 60_000, (expSec - 600) * 1000));
        }
      }
    }
  } catch {
    // fallback below
  }
  return new Date(Date.now() + 90 * 60_000);
}

interface BiliDashStream {
  id?: number;
  baseUrl?: string;
  base_url?: string;
  backupUrl?: string[];
  backup_url?: string[];
  bandwidth?: number;
  mimeType?: string;
  mime_type?: string;
  codecs?: string;
  codecid?: number;
  width?: number;
  height?: number;
}

function scoreBilibiliStreamUrl(rawUrl: string): number {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const hasCustomPort = Boolean(u.port && u.port !== "443" && u.port !== "80");
    if (host === "akamaized.net" || host.endsWith(".akamaized.net")) {
      return 10;
    }
    if (hasCustomPort || host.includes(".mcdn.") || host.startsWith("mcdn.")) {
      return 20;
    }
    if (
      host.endsWith(".bilivideo.com") ||
      host.endsWith(".bilivideo.cn") ||
      host.endsWith(".bilivideo.net") ||
      host.endsWith(".acgvideo.com")
    ) {
      if (/^upos-[a-z0-9-]+-mirror(cos|ali|bd|hw)(o\d+|b)?\./.test(host)) {
        return 100;
      }
      if (host.includes("mirrorcosov")) {
        return 85;
      }
      if (host.includes("mirror")) {
        return 80;
      }
      return 70;
    }
    return 50;
  } catch {
    return 0;
  }
}

export function rankBilibiliStreamUrls(item: BiliDashStream | undefined): string[] {
  if (!item) return [];
  const rawList = [
    item.baseUrl,
    item.base_url,
    ...(item.backupUrl ?? []),
    ...(item.backup_url ?? []),
  ];
  const seen = new Set<string>();
  const valid: Array<{ url: string; score: number; index: number }> = [];
  for (const raw of rawList) {
    const upgraded = upgradeHttps(raw);
    if (!upgraded || seen.has(upgraded)) continue;
    seen.add(upgraded);
    if (!isAllowedMediaProxyUrl(upgraded, "bilibili")) continue;
    valid.push({
      url: upgraded,
      score: scoreBilibiliStreamUrl(upgraded),
      index: valid.length,
    });
  }
  valid.sort((a, b) => b.score - a.score || a.index - b.index);
  return valid.map((entry) => entry.url);
}

const BILIBILI_FALLBACK_UPOS_HOSTS = [
  "upos-sz-mirrorcos.bilivideo.com",
  "upos-sz-mirrorali.bilivideo.com",
  "upos-sz-mirrorhw.bilivideo.com",
] as const;

export function expandBilibiliMirrorCandidates(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const expanded: Array<{ url: string; score: number; index: number }> = [];

  const pushCandidate = (candidate: string) => {
    const upgraded = upgradeHttps(candidate);
    if (!upgraded || seen.has(upgraded)) return;
    if (!isAllowedMediaProxyUrl(upgraded, "bilibili")) return;
    seen.add(upgraded);
    expanded.push({
      url: upgraded,
      score: scoreBilibiliStreamUrl(upgraded),
      index: expanded.length,
    });
  };

  for (const raw of urls) {
    pushCandidate(raw);
    const upgraded = upgradeHttps(raw);
    if (!upgraded || !isAllowedMediaProxyUrl(upgraded, "bilibili")) continue;
    try {
      const parsed = new URL(upgraded);
      const host = parsed.hostname.toLowerCase();
      if (/^upos-[a-z0-9-]+\.(?:bilivideo\.(?:com|cn|net)|akamaized\.net)$/.test(host)) {
        for (const mirrorHost of BILIBILI_FALLBACK_UPOS_HOSTS) {
          if (mirrorHost === host) continue;
          const cloned = new URL(upgraded);
          cloned.hostname = mirrorHost;
          cloned.port = "";
          pushCandidate(cloned.toString());
        }
      }
    } catch {
      // ignore malformed URL
    }
  }

  expanded.sort((a, b) => b.score - a.score || a.index - b.index);
  return expanded.map((entry) => entry.url);
}

function isBrowserAacAudioTrack(track: BiliDashStream): boolean {
  const codecs = (track.codecs ?? "").trim().toLowerCase();
  if (codecs) {
    return codecs.startsWith("mp4a.");
  }
  return track.id === 30280 || track.id === 30232 || track.id === 30216;
}

export function pickBilibiliAudioUrls(dashAudios: readonly BiliDashStream[]): {
  primary: string | null;
  backups: string[];
} {
  if (!dashAudios || dashAudios.length === 0) {
    return { primary: null, backups: [] };
  }
  const aacTracks = dashAudios.filter(isBrowserAacAudioTrack);
  const pool = aacTracks.length > 0 ? aacTracks : dashAudios;

  const scored = pool
    .map((track) => {
      const urls = rankBilibiliStreamUrls(track);
      if (urls.length === 0) return null;
      return {
        urls,
        hasReliableUpos: scoreBilibiliStreamUrl(urls[0]) >= 70,
        isAacLc: (track.codecs ?? "").toLowerCase().includes("mp4a.40.2"),
        bandwidth: track.bandwidth ?? 0,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (a.hasReliableUpos !== b.hasReliableUpos) {
        return Number(b.hasReliableUpos) - Number(a.hasReliableUpos);
      }
      if (a.isAacLc !== b.isAacLc) {
        return Number(b.isAacLc) - Number(a.isAacLc);
      }
      return b.bandwidth - a.bandwidth;
    });

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const item of scored) {
    for (const u of item.urls) {
      if (seen.has(u)) continue;
      seen.add(u);
      merged.push(u);
    }
  }

  return {
    primary: merged[0] ?? null,
    backups: merged.slice(1, 6),
  };
}

const BILI_QUALITY_LABELS: Record<number, { key: string; label: string; height: number }> = {
  127: { key: "4320p", label: "8K", height: 4320 },
  126: { key: "2160p-dv", label: "杜比视界", height: 2160 },
  125: { key: "2160p-hdr", label: "4K HDR", height: 2160 },
  120: { key: "2160p", label: "4K", height: 2160 },
  116: { key: "1080p60", label: "1080P60", height: 1080 },
  112: { key: "1080p-plus", label: "1080P+", height: 1080 },
  80: { key: "1080p", label: "1080P", height: 1080 },
  64: { key: "720p", label: "720P", height: 720 },
  32: { key: "480p", label: "480P", height: 480 },
  16: { key: "360p", label: "360P", height: 360 },
};

interface BiliPlayPayload {
  durl?: Array<{ url?: string; backup_url?: string[] }>;
  dash?: {
    video?: BiliDashStream[];
    audio?: BiliDashStream[];
  };
}

async function fetchBilibiliPlayDataDirect(
  bvId: string,
  cid: number | string,
  normalizedCookie = "",
): Promise<BiliPlayPayload | undefined> {
  const [mixinKey, buvid] = await Promise.all([
    getBilibiliWbiMixinKey(),
    getBilibiliBuvid(),
  ]);
  const cookieHeader = mergeBilibiliCookieWithBuvid(normalizedCookie, buvid);
  const signedQuery = signBilibiliWbiQuery(
    {
      bvid: bvId,
      cid: String(cid),
      qn: 120,
      fnval: 4048,
      fnver: 0,
      fourk: 1,
    },
    mixinKey,
  );
  const res = await fetchJson<{ code?: number; data?: BiliPlayPayload }>(
    `https://api.bilibili.com/x/player/wbi/playurl?${signedQuery}`,
    {
      method: "GET",
      headers: {
        "user-agent": BROWSER_UA,
        referer: "https://www.bilibili.com/",
        origin: "https://www.bilibili.com",
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
      timeoutMs: 12_000,
      retries: 1,
      provider: "bilibili",
    },
  );
  if (res.code === 0 && (res.data?.dash?.video?.length || res.data?.durl?.length)) {
    return res.data;
  }
  return undefined;
}

async function resolveBilibiliVideo(
  bvId: string,
  sourceUrl: string,
  apiKey: string,
  options: TikHubResolveOptions = {},
): Promise<ResolvedVideoMetadata> {
  const infoRes = await tikhubGet<{
    data?: {
      code?: number;
      data?: {
        bvid?: string;
        cid?: number;
        title?: string;
        pic?: string;
        duration?: number;
        owner?: { name?: string };
        pages?: Array<{ cid?: number }>;
      };
    };
  }>(`/api/v1/bilibili/web/fetch_one_video?bv_id=${encodeURIComponent(bvId)}`, apiKey);

  const info = infoRes.data?.data;
  const cid = info?.cid ?? info?.pages?.[0]?.cid;
  if (!info || !cid) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "未获取到 B 站视频信息或分 P cid", 502);
  }

  type BiliPlayResponse = {
    data?: {
      code?: number;
      data?: BiliPlayPayload;
    };
  };

  let playData: BiliPlayPayload | undefined;
  const cookie = options.bilibiliCookie ? normalizeBilibiliCookie(options.bilibiliCookie) : "";

  // Prefer server-direct WBI playurl first so CDN links are signed for the deployment server's own IP/region.
  try {
    playData = await fetchBilibiliPlayDataDirect(bvId, cid, cookie);
  } catch (err) {
    console.warn(
      "[tikhub.bilibili.wbi] direct playurl failed, falling back to TikHub",
      err instanceof Error ? err.message : err,
    );
  }

  if (!playData && cookie) {
    try {
      const vipRes = await tikhubRequest<BiliPlayResponse>(
        "/api/v1/bilibili/web/fetch_vip_video_playurl",
        apiKey,
        {
          method: "POST",
          body: { bv_id: bvId, cid: String(cid), cookie },
        },
      );
      if (vipRes.data?.data?.dash?.video?.length || vipRes.data?.data?.durl?.length) {
        playData = vipRes.data.data;
      }
    } catch {
      // Fall back to standard endpoint below
    }
  }

  if (!playData) {
    const playRes = await tikhubGet<BiliPlayResponse>(
      `/api/v1/bilibili/web/fetch_video_playurl?bv_id=${encodeURIComponent(bvId)}&cid=${encodeURIComponent(String(cid))}`,
      apiKey,
    );
    playData = playRes.data?.data;
  }

  const dashVideos = playData?.dash?.video ?? [];
  const dashAudios = playData?.dash?.audio ?? [];
  const { primary: bestAudioUrl, backups: bestBackupAudioUrls } =
    pickBilibiliAudioUrls(dashAudios);

  const streamVariants: FocusVideoStreamVariant[] = [];

  if (dashVideos.length > 0) {
    const groups = new Map<string, BiliDashStream[]>();
    for (const stream of dashVideos) {
      const rankedUrls = rankBilibiliStreamUrls(stream);
      if (rankedUrls.length === 0) continue;
      const mapped = stream.id ? BILI_QUALITY_LABELS[stream.id] : undefined;
      const fallbackHeight =
        stream.width && stream.height ? Math.min(stream.width, stream.height) : (stream.height ?? 480);
      const key = mapped?.key ?? `${fallbackHeight}p`;
      const bucket = groups.get(key) ?? [];
      bucket.push(stream);
      groups.set(key, bucket);
    }

    for (const [key, group] of groups.entries()) {
      const h264Group = group.filter(
        (v) => v.codecid === 7 || (v.codecs ?? "").toLowerCase().includes("avc1"),
      );
      const av1Group = group.filter(
        (v) => v.codecid === 13 || (v.codecs ?? "").toLowerCase().includes("av01"),
      );
      const codecPool =
        h264Group.length > 0 ? h264Group : av1Group.length > 0 ? av1Group : group;
      const sortedPool = codecPool
        .slice()
        .sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));

      let picked: BiliDashStream | undefined;
      let rankedVideoUrls: string[] = [];
      for (const candidate of sortedPool) {
        const urls = rankBilibiliStreamUrls(candidate);
        if (urls.length > 0) {
          picked = candidate;
          rankedVideoUrls = urls;
          break;
        }
      }
      if (!picked || rankedVideoUrls.length === 0) continue;

      const mapped = picked.id ? BILI_QUALITY_LABELS[picked.id] : undefined;
      const height =
        mapped?.height ??
        (picked.width && picked.height ? Math.min(picked.width, picked.height) : (picked.height ?? 480));
      streamVariants.push({
        key,
        label: mapped?.label ?? `${height}P`,
        height,
        bandwidth: picked.bandwidth ?? null,
        videoUrl: rankedVideoUrls[0],
        audioUrl: bestAudioUrl,
        backupVideoUrls: rankedVideoUrls.slice(1, 4),
        backupAudioUrls: bestBackupAudioUrls,
      });
    }
  } else if (playData?.durl && playData.durl.length > 0) {
    const rawDurls = [playData.durl[0]?.url, ...(playData.durl[0]?.backup_url ?? [])];
    const durlCandidates: string[] = [];
    for (const raw of rawDurls) {
      const upgraded = upgradeHttps(raw);
      if (
        upgraded &&
        !durlCandidates.includes(upgraded) &&
        isAllowedMediaProxyUrl(upgraded, "bilibili")
      ) {
        durlCandidates.push(upgraded);
      }
    }
    if (durlCandidates.length > 0) {
      streamVariants.push({
        key: "480p",
        label: "MP4",
        height: 480,
        bandwidth: null,
        videoUrl: durlCandidates[0],
        audioUrl: null,
        backupVideoUrls: durlCandidates.slice(1, 4),
        backupAudioUrls: [],
      });
    }
  }

  streamVariants.sort(
    (a, b) => b.height - a.height || (b.bandwidth ?? 0) - (a.bandwidth ?? 0),
  );

  const primary = selectQualityVariant(streamVariants, options.preferredQuality);
  if (!primary) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "未从 B 站接口获取到可用的视频播放流", 502);
  }

  return {
    platform: "bilibili",
    canonicalKey: `bilibili:${bvId}`,
    sourceUrl,
    title: (info.title ?? bvId).trim(),
    author: info.owner?.name?.trim() || null,
    coverUrl: upgradeHttps(info.pic),
    durationSec: typeof info.duration === "number" ? Math.round(info.duration) : null,
    videoStreamUrl: primary.videoUrl,
    audioStreamUrl: primary.audioUrl,
    streamVariants,
    streamQuality: primary.label,
    streamExpiresAt: parseBilibiliExpiry(primary.videoUrl),
  };
}

interface DouyinBitRateItem {
  bit_rate?: number;
  gear_name?: string;
  is_h265?: number;
  play_addr?: {
    url_list?: string[];
    width?: number;
    height?: number;
  };
}

async function resolveDouyinVideo(
  parsed: ReturnType<typeof parseVideoSourceInput>,
  apiKey: string,
  options: TikHubResolveOptions = {},
): Promise<ResolvedVideoMetadata> {
  const endpoint =
    parsed.videoId && !parsed.shareUrl?.includes("v.douyin.com")
      ? `/api/v1/douyin/app/v3/fetch_one_video?aweme_id=${encodeURIComponent(parsed.videoId)}`
      : `/api/v1/douyin/app/v3/fetch_one_video_by_share_url?share_url=${encodeURIComponent(parsed.shareUrl ?? parsed.sourceUrl)}`;

  const res = await tikhubGet<{
    data?: {
      aweme_detail?: {
        aweme_id?: string;
        desc?: string;
        author?: { nickname?: string };
        images?: unknown[];
        video?: {
          duration?: number;
          cover?: { url_list?: string[] };
          origin_cover?: { url_list?: string[] };
          play_addr?: { url_list?: string[]; width?: number; height?: number };
          bit_rate?: DouyinBitRateItem[];
        };
      };
    };
  }>(endpoint, apiKey);

  const detail = res.data?.aweme_detail;
  if (!detail) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "未获取到抖音视频详情，请确认链接有效且未设为私密", 502);
  }
  if (Array.isArray(detail.images) && detail.images.length > 0 && !detail.video?.play_addr?.url_list?.length) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "该抖音作品为图文笔记，不支持作为视频背景", 400);
  }

  const bitRates = detail.video?.bit_rate ?? [];
  const h264Rates = bitRates.filter((item) => (item.is_h265 ?? 0) === 0 && (item.play_addr?.url_list?.length ?? 0) > 0);
  const pool = h264Rates.length > 0 ? h264Rates : bitRates;

  const grouped = new Map<number, { item: DouyinBitRateItem; url: string }>();
  for (const item of pool) {
    const candidate = (item.play_addr?.url_list ?? []).find((u) =>
      isAllowedMediaProxyUrl(u, "douyin"),
    );
    if (!candidate) continue;
    const w = item.play_addr?.width ?? 0;
    const h = item.play_addr?.height ?? 0;
    const normHeight = w > 0 && h > 0 ? Math.min(w, h) : (h || w || 720);
    const existing = grouped.get(normHeight);
    if (!existing || (item.bit_rate ?? 0) > (existing.item.bit_rate ?? 0)) {
      grouped.set(normHeight, { item, url: upgradeHttps(candidate) ?? candidate });
    }
  }

  const streamVariants: FocusVideoStreamVariant[] = Array.from(grouped.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([height, { item, url }]) => ({
      key: `${height}p`,
      label: `${height}P`,
      height,
      bandwidth: item.bit_rate ?? null,
      videoUrl: url,
      audioUrl: null,
    }));

  if (streamVariants.length === 0) {
    const fallback = (detail.video?.play_addr?.url_list ?? []).find((u) =>
      isAllowedMediaProxyUrl(u, "douyin"),
    );
    if (fallback) {
      const w = detail.video?.play_addr?.width ?? 0;
      const h = detail.video?.play_addr?.height ?? 0;
      const normHeight = w > 0 && h > 0 ? Math.min(w, h) : (h || w || 720);
      streamVariants.push({
        key: `${normHeight}p`,
        label: `${normHeight}P`,
        height: normHeight,
        bandwidth: null,
        videoUrl: upgradeHttps(fallback) ?? fallback,
        audioUrl: null,
      });
    }
  }

  const primary = selectQualityVariant(streamVariants, options.preferredQuality);
  if (!primary) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "未从抖音接口获取到可用的 MP4 播放流", 502);
  }

  const firstLineTitle = (detail.desc ?? "")
    .split(/\r?\n/)[0]
    ?.replace(/#[^\s#]+/g, "")
    .trim();
  const coverUrl =
    upgradeHttps(detail.video?.origin_cover?.url_list?.[0]) ??
    upgradeHttps(detail.video?.cover?.url_list?.[0]);

  return {
    platform: "douyin",
    canonicalKey: parsed.canonicalKey,
    sourceUrl: parsed.sourceUrl,
    title: firstLineTitle ? firstLineTitle.slice(0, 120) : `抖音视频 ${detail.aweme_id ?? ""}`.trim(),
    author: detail.author?.nickname?.trim() || null,
    coverUrl,
    durationSec:
      typeof detail.video?.duration === "number" && detail.video.duration > 0
        ? Math.round(detail.video.duration / 1000)
        : null,
    videoStreamUrl: primary.videoUrl,
    audioStreamUrl: null,
    streamVariants,
    streamQuality: primary.label,
    streamExpiresAt: new Date(Date.now() + 90 * 60_000),
  };
}

interface YouTubeFormatItem {
  itag?: number | string;
  mime_type?: string;
  bitrate?: number;
  width?: number;
  height?: number;
  quality?: string;
  quality_label?: string;
  content_length?: number | null;
  type?: string;
  url?: string;
}

async function resolveYouTubeVideo(
  videoId: string,
  sourceUrl: string,
  apiKey: string,
  options: TikHubResolveOptions = {},
): Promise<ResolvedVideoMetadata> {
  const res = await tikhubGet<{
    data?: {
      video_id?: string;
      title?: string;
      author?: string;
      length_seconds?: number;
      thumbnail?: string | { url?: string };
      expires_in_seconds?: number;
      formats?: YouTubeFormatItem[];
      adaptive_formats?: YouTubeFormatItem[];
    };
  }>(`/api/v1/youtube/web_v2/get_video_streams_v2?video_id=${encodeURIComponent(videoId)}`, apiKey);

  const data = res.data;
  if (!data) {
    throw new TikHubError("TIKHUB_PARSE_FAILED", "未获取到 YouTube 视频流信息", 502);
  }

  const adaptive = data.adaptive_formats ?? [];
  const muxed = data.formats ?? [];

  const adaptiveAudios = adaptive
    .filter(
      (f) =>
        Boolean(f.url) &&
        isAllowedMediaProxyUrl(f.url!, "youtube") &&
        (f.mime_type ?? "").toLowerCase().startsWith("audio/mp4") &&
        Number(f.content_length ?? 0) > 0,
    )
    .sort((a, b) => {
      const aDrc = String(a.itag).includes("drc") ? 1 : 0;
      const bDrc = String(b.itag).includes("drc") ? 1 : 0;
      if (aDrc !== bDrc) return aDrc - bDrc;
      return (b.bitrate ?? 0) - (a.bitrate ?? 0);
    });
  const bestAudioUrl = adaptiveAudios[0]?.url ?? null;

  const grouped = new Map<number, YouTubeFormatItem>();
  if (bestAudioUrl) {
    for (const f of adaptive) {
      if (
        !f.url ||
        !isAllowedMediaProxyUrl(f.url, "youtube") ||
        !(f.mime_type ?? "").toLowerCase().startsWith("video/mp4") ||
        Number(f.content_length ?? 0) <= 0
      ) {
        continue;
      }
      const w = f.width ?? 0;
      const h = f.height ?? 0;
      const normHeight = w > 0 && h > 0 ? Math.min(w, h) : (h || 480);
      const prev = grouped.get(normHeight);
      if (!prev || (f.bitrate ?? 0) > (prev.bitrate ?? 0)) {
        grouped.set(normHeight, f);
      }
    }
  }

  const streamVariants: FocusVideoStreamVariant[] = Array.from(grouped.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([height, f]) => ({
      key: `${height}p`,
      label: height >= 2000 ? "4K" : `${height}P`,
      height,
      bandwidth: f.bitrate ? Math.round(f.bitrate * 1000) : null,
      videoUrl: f.url!,
      audioUrl: bestAudioUrl,
    }));

  if (streamVariants.length === 0) {
    const muxedMp4 = muxed
      .filter(
        (f) =>
          Boolean(f.url) &&
          isAllowedMediaProxyUrl(f.url!, "youtube") &&
          (f.mime_type ?? "").toLowerCase().includes("video/mp4"),
      )
      .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));

    for (const f of muxedMp4) {
      const w = f.width ?? 0;
      const h = f.height ?? 0;
      const normHeight = w > 0 && h > 0 ? Math.min(w, h) : (h || 360);
      if (!streamVariants.some((v) => v.height === normHeight)) {
        streamVariants.push({
          key: `${normHeight}p`,
          label: `${normHeight}P`,
          height: normHeight,
          bandwidth: f.bitrate ? Math.round(f.bitrate * 1000) : null,
          videoUrl: f.url!,
          audioUrl: null,
        });
      }
    }
  }

  const primary = selectQualityVariant(streamVariants, options.preferredQuality);

  const rawThumb =
    typeof data.thumbnail === "string"
      ? data.thumbnail
      : data.thumbnail?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const expiresSec =
    typeof data.expires_in_seconds === "number" && data.expires_in_seconds > 0
      ? Math.max(600, data.expires_in_seconds - 600)
      : 4 * 3600;

  return {
    platform: "youtube",
    canonicalKey: `youtube:${videoId}`,
    sourceUrl,
    title: (data.title ?? videoId).trim(),
    author: data.author?.trim() || null,
    coverUrl: upgradeHttps(rawThumb),
    durationSec: typeof data.length_seconds === "number" ? Math.round(data.length_seconds) : null,
    videoStreamUrl: primary?.videoUrl ?? sourceUrl,
    audioStreamUrl: primary?.audioUrl ?? null,
    streamVariants,
    streamQuality: primary?.label ?? "自动",
    streamExpiresAt: new Date(Date.now() + expiresSec * 1000),
  };
}

export async function fetchYouTubeMetadataFallback(
  videoId: string,
  sourceUrl: string,
): Promise<ResolvedVideoMetadata> {
  let title = `YouTube 视频 ${videoId}`;
  let author: string | null = null;
  let coverUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const oembed = await fetchJson<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    }>(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(sourceUrl)}&format=json`,
      {
        method: "GET",
        headers: { "user-agent": BROWSER_UA },
        timeoutMs: 6_000,
        retries: 0,
        provider: "youtube",
      },
    );
    if (oembed.title?.trim()) {
      title = oembed.title.trim();
    }
    if (oembed.author_name?.trim()) {
      author = oembed.author_name.trim();
    }
    const upgraded = upgradeHttps(oembed.thumbnail_url);
    if (upgraded) {
      coverUrl = upgraded;
    }
  } catch {
    // Domestic servers may not have direct outbound access to youtube.com; keep default metadata.
  }

  return {
    platform: "youtube",
    canonicalKey: `youtube:${videoId}`,
    sourceUrl,
    title,
    author,
    coverUrl,
    durationSec: null,
    videoStreamUrl: sourceUrl,
    audioStreamUrl: null,
    streamVariants: [],
    streamQuality: "自动",
    streamExpiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
  };
}

export async function resolveVideoViaTikHub(
  rawInput: string,
  apiKey: string,
  options: TikHubResolveOptions = {},
): Promise<ResolvedVideoMetadata> {
  let parsed: ReturnType<typeof parseVideoSourceInput>;
  try {
    parsed = parseVideoSourceInput(rawInput);
  } catch (err) {
    throw new TikHubError(
      "VALIDATION_ERROR",
      err instanceof Error ? err.message : "视频链接格式无效",
      400,
    );
  }

  if (parsed.platform === "bilibili" && parsed.needsShortUrlResolve && parsed.shareUrl) {
    const resolvedUrl = await resolveBilibiliShortUrl(parsed.shareUrl);
    try {
      parsed = parseVideoSourceInput(resolvedUrl);
    } catch {
      throw new TikHubError("TIKHUB_PARSE_FAILED", "无法从 B 站短链中解析出 BV 视频号", 400);
    }
  }

  if (parsed.platform === "bilibili") {
    if (!parsed.videoId) {
      throw new TikHubError("VALIDATION_ERROR", "未能提取到 B 站 BV 号", 400);
    }
    return resolveBilibiliVideo(parsed.videoId, parsed.sourceUrl, apiKey, options);
  }

  if (parsed.platform === "douyin") {
    return resolveDouyinVideo(parsed, apiKey, options);
  }

  if (!parsed.videoId) {
    throw new TikHubError("VALIDATION_ERROR", "未能提取到 YouTube 视频 ID", 400);
  }
  return resolveYouTubeVideo(parsed.videoId, parsed.sourceUrl, apiKey, options);
}
