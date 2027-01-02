import { and, desc, eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type {
  Attachment,
  FocusVideoBackground,
  FocusVideoStreamVariant,
} from "@/db/schema";
import { FocusServiceError } from "@/lib/focus";
import {
  FOCUS_MAX_CUSTOM_WALLPAPERS,
  PRESET_VIDEOS,
  PRESET_WALLPAPERS,
  extractYouTubeVideoId,
  isStreamCacheFresh,
  parseVideoSourceInput,
  selectQualityVariant,
  type FocusImmersivePrefs,
  type FocusImmersiveState,
  type FocusVideoItem,
  type FocusVideoPlatform,
  type FocusVideoPlayback,
  type FocusVideoQualityOption,
  type FocusWallpaperItem,
} from "@/lib/focus-immersive";
import {
  getBilibiliCookie,
  getFocusImmersivePrefs,
  getTikHubApiKey,
  saveFocusImmersivePrefs,
} from "@/lib/settings";
import {
  fetchYouTubeMetadataFallback,
  resolveVideoViaTikHub,
  TikHubError,
  type ResolvedVideoMetadata,
} from "@/lib/tikhub";
import { deleteUploadById, saveUploadedBuffer } from "@/lib/uploads";

export const FOCUS_WALLPAPER_ENTITY_TYPE = "focus_wallpaper";

const PRESET_DEF_BY_KEY = new Map(PRESET_VIDEOS.map((p) => [p.presetKey, p]));

function extractAvailableQualities(row: FocusVideoBackground): FocusVideoQualityOption[] {
  const variants = row.streamVariants ?? [];
  if (variants.length > 0) {
    return variants.map((v) => ({
      key: v.key,
      label: v.label,
      height: v.height,
    }));
  }
  if (row.streamQuality) {
    const numMatch = /(\d{3,4})/.exec(row.streamQuality);
    const height = numMatch ? Number(numMatch[1]) : 480;
    return [
      {
        key: `${height}p`,
        label: row.streamQuality.toUpperCase(),
        height,
      },
    ];
  }
  return [];
}

export function serializeFocusVideoItem(row: FocusVideoBackground): FocusVideoItem {
  const nowMs = Date.now();
  const youtubeVideoId =
    row.platform === "youtube"
      ? extractYouTubeVideoId(row.canonicalKey, row.sourceUrl)
      : null;
  const hasValidStream =
    row.platform === "youtube"
      ? Boolean(youtubeVideoId)
      : isStreamCacheFresh(Boolean(row.videoStreamUrl), row.streamExpiresAt, nowMs);
  const presetDef = row.presetKey ? PRESET_DEF_BY_KEY.get(row.presetKey) : undefined;
  return {
    id: row.id,
    presetKey: row.presetKey ?? null,
    isPreset: row.isPreset,
    platform: row.platform as FocusVideoPlatform,
    sourceUrl: row.sourceUrl,
    title: row.title,
    author: row.author ?? presetDef?.defaultAuthor ?? null,
    coverUrl: presetDef?.defaultCoverUrl ?? row.coverUrl ?? null,
    durationSec: row.durationSec ?? presetDef?.defaultDurationSec ?? null,
    streamQuality: row.streamQuality ?? null,
    availableQualities: row.platform === "youtube" ? [] : extractAvailableQualities(row),
    hasValidStream,
    hasAudioTrack: row.platform === "youtube" ? true : Boolean(row.audioStreamUrl),
    streamExpiresAt: row.streamExpiresAt ? new Date(row.streamExpiresAt).toISOString() : null,
    lastParsedAt: row.lastParsedAt ? new Date(row.lastParsedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function buildVideoPlaybackPayload(
  row: FocusVideoBackground,
  requestedQuality?: string | null,
): FocusVideoPlayback {
  const ver = row.lastParsedAt ? new Date(row.lastParsedAt).getTime() : Date.now();
  const isYouTube = row.platform === "youtube";
  const youtubeVideoId = isYouTube
    ? extractYouTubeVideoId(row.canonicalKey, row.sourceUrl)
    : null;
  const isPortraitHint = Boolean(row.rawInput && /\/shorts\//i.test(row.rawInput));
  const presetDef = row.presetKey ? PRESET_DEF_BY_KEY.get(row.presetKey) : undefined;

  if (isYouTube) {
    return {
      id: row.id,
      platform: "youtube",
      title: row.title,
      author: row.author ?? presetDef?.defaultAuthor ?? null,
      coverUrl: presetDef?.defaultCoverUrl ?? row.coverUrl ?? null,
      streamQuality: "YouTube 自动",
      qualityKey: null,
      availableQualities: [],
      proxyVideoUrl: `/api/focus/videos/${row.id}/stream?track=video&v=${ver}`,
      proxyAudioUrl: null,
      directVideoUrl: null,
      directAudioUrl: null,
      youtubeVideoId,
      isPortraitHint,
      hasAudioTrack: true,
      expiresAt: row.streamExpiresAt ? new Date(row.streamExpiresAt).toISOString() : null,
    };
  }

  const variants: FocusVideoStreamVariant[] = row.streamVariants ?? [];
  const chosen = variants.length > 0 ? selectQualityVariant(variants, requestedQuality) : null;
  const availableQualities = extractAvailableQualities(row);
  const qualityKey = chosen?.key ?? availableQualities[0]?.key ?? null;
  const qualityQuery = qualityKey ? `&quality=${encodeURIComponent(qualityKey)}` : "";

  const proxyVideoUrl = `/api/focus/videos/${row.id}/stream?track=video${qualityQuery}&v=${ver}`;
  const selectedAudioUrl = chosen ? chosen.audioUrl : row.audioStreamUrl;
  const proxyAudioUrl = selectedAudioUrl
    ? `/api/focus/videos/${row.id}/stream?track=audio${qualityQuery}&v=${ver}`
    : null;

  return {
    id: row.id,
    platform: row.platform as FocusVideoPlatform,
    title: row.title,
    author: row.author ?? presetDef?.defaultAuthor ?? null,
    coverUrl: presetDef?.defaultCoverUrl ?? row.coverUrl ?? null,
    streamQuality: chosen?.label ?? row.streamQuality ?? null,
    qualityKey,
    availableQualities,
    proxyVideoUrl,
    proxyAudioUrl,
    directVideoUrl: null,
    directAudioUrl: null,
    youtubeVideoId: null,
    isPortraitHint: false,
    hasAudioTrack: Boolean(selectedAudioUrl),
    expiresAt: row.streamExpiresAt ? new Date(row.streamExpiresAt).toISOString() : null,
  };
}

export async function ensurePresetVideosSeeded(dbOverride?: DB): Promise<void> {
  const db = dbOverride ?? (await getDb());
  const existing = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .where(eq(schema.focusVideoBackgrounds.isPreset, true));

  const existingByKey = new Map(
    existing.filter((r) => Boolean(r.presetKey)).map((r) => [r.presetKey!, r]),
  );

  for (const preset of PRESET_VIDEOS) {
    const row = existingByKey.get(preset.presetKey);
    if (!row) {
      const parsed = parseVideoSourceInput(preset.sourceUrl);
      await db
        .insert(schema.focusVideoBackgrounds)
        .values({
          presetKey: preset.presetKey,
          isPreset: true,
          platform: preset.platform,
          canonicalKey: parsed.canonicalKey,
          sourceUrl: preset.sourceUrl,
          rawInput: preset.rawInput,
          title: preset.defaultTitle,
          author: preset.defaultAuthor,
          coverUrl: preset.defaultCoverUrl,
          durationSec: preset.defaultDurationSec,
        })
        .onConflictDoNothing();
      continue;
    }

    // Backfill legacy preset rows that were seeded before default metadata/covers were added
    const needsBackfill =
      !row.author ||
      !row.durationSec ||
      !row.coverUrl ||
      !row.coverUrl.startsWith("/wallpapers/covers/");

    if (needsBackfill) {
      await db
        .update(schema.focusVideoBackgrounds)
        .set({
          title: row.lastParsedAt ? row.title : preset.defaultTitle,
          author: row.author || preset.defaultAuthor,
          durationSec: row.durationSec ?? preset.defaultDurationSec,
          coverUrl: preset.defaultCoverUrl,
          updatedAt: new Date(),
        })
        .where(eq(schema.focusVideoBackgrounds.id, row.id));
    }
  }
}

export async function listFocusWallpapers(dbOverride?: DB): Promise<{
  wallpapers: FocusWallpaperItem[];
  customCount: number;
  maxCustomCount: number;
}> {
  const db = dbOverride ?? (await getDb());
  const rows = await db
    .select()
    .from(schema.attachments)
    .where(eq(schema.attachments.entityType, FOCUS_WALLPAPER_ENTITY_TYPE))
    .orderBy(desc(schema.attachments.createdAt));

  const customItems: FocusWallpaperItem[] = rows.map((row: Attachment) => ({
    id: row.id,
    url: `/api/uploads/${row.id}`,
    label: row.filename.replace(/\.[^.]+$/, "") || "自定义壁纸",
    isPreset: false,
    createdAt: new Date(row.createdAt).toISOString(),
  }));

  return {
    wallpapers: [...PRESET_WALLPAPERS, ...customItems],
    customCount: customItems.length,
    maxCustomCount: FOCUS_MAX_CUSTOM_WALLPAPERS,
  };
}

export async function uploadFocusWallpaper(
  { buffer, filename }: { buffer: Buffer; filename: string },
  dbOverride?: DB,
): Promise<FocusWallpaperItem> {
  const db = dbOverride ?? (await getDb());
  const existing = await db
    .select({ id: schema.attachments.id })
    .from(schema.attachments)
    .where(eq(schema.attachments.entityType, FOCUS_WALLPAPER_ENTITY_TYPE));

  if (existing.length >= FOCUS_MAX_CUSTOM_WALLPAPERS) {
    throw new FocusServiceError(
      "LIMIT_EXCEEDED",
      `最多只能上传 ${FOCUS_MAX_CUSTOM_WALLPAPERS} 张自定义壁纸，请先删除不需要的壁纸`,
      409,
    );
  }

  const saved = await saveUploadedBuffer({
    buffer,
    filename,
    entityType: FOCUS_WALLPAPER_ENTITY_TYPE,
    db,
  });

  return {
    id: saved.id,
    url: `/api/uploads/${saved.id}`,
    label: saved.filename.replace(/\.[^.]+$/, "") || "自定义壁纸",
    isPreset: false,
    createdAt: new Date(saved.createdAt).toISOString(),
  };
}

export async function deleteFocusWallpaper(
  id: string,
  dbOverride?: DB,
): Promise<{ deleted: boolean; prefs: FocusImmersivePrefs }> {
  const db = dbOverride ?? (await getDb());
  const [row] = await db
    .select()
    .from(schema.attachments)
    .where(
      and(
        eq(schema.attachments.id, id),
        eq(schema.attachments.entityType, FOCUS_WALLPAPER_ENTITY_TYPE),
      ),
    )
    .limit(1);

  if (!row) {
    throw new FocusServiceError("NOT_FOUND", "壁纸不存在或不可删除", 404);
  }

  const deleted = await deleteUploadById(id, db);
  if (!deleted) {
    throw new FocusServiceError("NOT_FOUND", "壁纸不存在", 404);
  }

  let prefs = await getFocusImmersivePrefs(db);
  if (prefs.backgroundType === "wallpaper" && prefs.backgroundId === id) {
    prefs = await saveFocusImmersivePrefs(
      { backgroundType: "wallpaper", backgroundId: "preset-1" },
      db,
    );
  }

  return { deleted: true, prefs };
}

export async function listFocusVideos(dbOverride?: DB): Promise<{
  presets: FocusVideoItem[];
  history: FocusVideoItem[];
}> {
  const db = dbOverride ?? (await getDb());
  await ensurePresetVideosSeeded(db);

  const rows = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .orderBy(desc(schema.focusVideoBackgrounds.lastUsedAt), desc(schema.focusVideoBackgrounds.createdAt));

  const presetOrder = new Map(PRESET_VIDEOS.map((p, idx) => [p.presetKey, idx]));
  const presets = rows
    .filter((r) => r.isPreset)
    .sort(
      (a, b) =>
        (presetOrder.get(a.presetKey ?? "") ?? 999) -
        (presetOrder.get(b.presetKey ?? "") ?? 999),
    )
    .map(serializeFocusVideoItem);

  const history = rows.filter((r) => !r.isPreset).map(serializeFocusVideoItem);
  return { presets, history };
}

export async function parseAndSaveFocusVideo(
  rawInput: string,
  dbOverride?: DB,
): Promise<{ video: FocusVideoItem; playback: FocusVideoPlayback }> {
  const db = dbOverride ?? (await getDb());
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

  const [apiKey, bilibiliCookie, prefs] = await Promise.all([
    getTikHubApiKey(db),
    getBilibiliCookie(db),
    getFocusImmersivePrefs(db),
  ]);

  let resolved: ResolvedVideoMetadata;
  if (parsed.platform === "youtube" && parsed.videoId) {
    if (apiKey) {
      try {
        resolved = await resolveVideoViaTikHub(rawInput, apiKey, {
          bilibiliCookie,
          preferredQuality: prefs.preferredQuality,
        });
      } catch {
        resolved = await fetchYouTubeMetadataFallback(parsed.videoId, parsed.sourceUrl);
      }
    } else {
      resolved = await fetchYouTubeMetadataFallback(parsed.videoId, parsed.sourceUrl);
    }
  } else {
    if (!apiKey) {
      throw new TikHubError(
        "TIKHUB_KEY_MISSING",
        "尚未配置 TikHub API Key，请前往「设置 → 安全与 API」配置后再解析",
        400,
      );
    }
    resolved = await resolveVideoViaTikHub(rawInput, apiKey, {
      bilibiliCookie,
      preferredQuality: prefs.preferredQuality,
    });
  }
  const now = new Date();

  const [existing] = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .where(
      and(
        eq(schema.focusVideoBackgrounds.isPreset, false),
        eq(schema.focusVideoBackgrounds.canonicalKey, resolved.canonicalKey),
      ),
    )
    .limit(1);

  let row: FocusVideoBackground;
  if (existing) {
    const [updated] = await db
      .update(schema.focusVideoBackgrounds)
      .set({
        sourceUrl: resolved.sourceUrl,
        rawInput: rawInput.trim(),
        title: resolved.title,
        author: resolved.author,
        coverUrl: resolved.coverUrl,
        durationSec: resolved.durationSec,
        videoStreamUrl: resolved.videoStreamUrl,
        audioStreamUrl: resolved.audioStreamUrl,
        streamVariants: resolved.streamVariants,
        streamQuality: resolved.streamQuality,
        streamExpiresAt: resolved.streamExpiresAt,
        lastParsedAt: now,
        lastUsedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.focusVideoBackgrounds.id, existing.id))
      .returning();
    row = updated;
  } else {
    const [inserted] = await db
      .insert(schema.focusVideoBackgrounds)
      .values({
        presetKey: null,
        isPreset: false,
        platform: resolved.platform,
        canonicalKey: resolved.canonicalKey,
        sourceUrl: resolved.sourceUrl,
        rawInput: rawInput.trim(),
        title: resolved.title,
        author: resolved.author,
        coverUrl: resolved.coverUrl,
        durationSec: resolved.durationSec,
        videoStreamUrl: resolved.videoStreamUrl,
        audioStreamUrl: resolved.audioStreamUrl,
        streamVariants: resolved.streamVariants,
        streamQuality: resolved.streamQuality,
        streamExpiresAt: resolved.streamExpiresAt,
        lastParsedAt: now,
        lastUsedAt: now,
      })
      .returning();
    row = inserted;
  }

  return {
    video: serializeFocusVideoItem(row),
    playback: buildVideoPlaybackPayload(row, prefs.preferredQuality),
  };
}

export async function resolvePlayableFocusVideo(
  id: string,
  options: { forceRefresh?: boolean; quality?: string | null; db?: DB } = {},
): Promise<{ video: FocusVideoItem; playback: FocusVideoPlayback }> {
  const db = options.db ?? (await getDb());
  await ensurePresetVideosSeeded(db);

  const [existing] = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .where(eq(schema.focusVideoBackgrounds.id, id))
    .limit(1);

  if (!existing) {
    throw new FocusServiceError("NOT_FOUND", "视频背景记录不存在", 404);
  }

  const prefs = await getFocusImmersivePrefs(db);
  const requestedQuality = options.quality ?? prefs.preferredQuality;
  const youtubeVideoId =
    existing.platform === "youtube"
      ? extractYouTubeVideoId(existing.canonicalKey, existing.sourceUrl)
      : null;

  const cacheFresh =
    existing.platform === "youtube"
      ? Boolean(youtubeVideoId)
      : isStreamCacheFresh(Boolean(existing.videoStreamUrl), existing.streamExpiresAt);

  if (cacheFresh && !options.forceRefresh) {
    const [touched] = await db
      .update(schema.focusVideoBackgrounds)
      .set({ lastUsedAt: new Date() })
      .where(eq(schema.focusVideoBackgrounds.id, existing.id))
      .returning();
    const row = touched ?? existing;
    return {
      video: serializeFocusVideoItem(row),
      playback: buildVideoPlaybackPayload(row, requestedQuality),
    };
  }

  const [apiKey, bilibiliCookie] = await Promise.all([
    getTikHubApiKey(db),
    getBilibiliCookie(db),
  ]);

  let resolved: ResolvedVideoMetadata;
  if (existing.platform === "youtube" && youtubeVideoId) {
    if (apiKey) {
      try {
        resolved = await resolveVideoViaTikHub(
          existing.rawInput?.trim() || existing.sourceUrl,
          apiKey,
          { bilibiliCookie, preferredQuality: requestedQuality },
        );
      } catch {
        resolved = await fetchYouTubeMetadataFallback(youtubeVideoId, existing.sourceUrl);
      }
    } else {
      resolved = await fetchYouTubeMetadataFallback(youtubeVideoId, existing.sourceUrl);
    }
  } else {
    if (!apiKey) {
      throw new TikHubError(
        "TIKHUB_KEY_MISSING",
        "尚未配置 TikHub API Key，请前往「设置 → 安全与 API」配置后再播放视频背景",
        400,
      );
    }
    resolved = await resolveVideoViaTikHub(
      existing.rawInput?.trim() || existing.sourceUrl,
      apiKey,
      { bilibiliCookie, preferredQuality: requestedQuality },
    );
  }
  const presetDef = existing.presetKey ? PRESET_DEF_BY_KEY.get(existing.presetKey) : undefined;
  const now = new Date();
  const [updated] = await db
    .update(schema.focusVideoBackgrounds)
    .set({
      sourceUrl: resolved.sourceUrl,
      title: resolved.title || existing.title,
      author: resolved.author ?? existing.author,
      coverUrl: presetDef?.defaultCoverUrl ?? resolved.coverUrl ?? existing.coverUrl,
      durationSec: resolved.durationSec ?? existing.durationSec,
      videoStreamUrl: resolved.videoStreamUrl,
      audioStreamUrl: resolved.audioStreamUrl,
      streamVariants: resolved.streamVariants,
      streamQuality: resolved.streamQuality,
      streamExpiresAt: resolved.streamExpiresAt,
      lastParsedAt: now,
      lastUsedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.focusVideoBackgrounds.id, existing.id))
    .returning();

  const finalRow = updated ?? existing;
  return {
    video: serializeFocusVideoItem(finalRow),
    playback: buildVideoPlaybackPayload(finalRow, requestedQuality),
  };
}

export async function deleteFocusVideo(
  id: string,
  dbOverride?: DB,
): Promise<{ deleted: boolean; prefs: FocusImmersivePrefs }> {
  const db = dbOverride ?? (await getDb());
  const [existing] = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .where(eq(schema.focusVideoBackgrounds.id, id))
    .limit(1);

  if (!existing) {
    throw new FocusServiceError("NOT_FOUND", "视频解析记录不存在", 404);
  }
  if (existing.isPreset) {
    throw new FocusServiceError("PRESET_IMMUTABLE", "系统预设视频不可删除", 400);
  }

  await db
    .delete(schema.focusVideoBackgrounds)
    .where(eq(schema.focusVideoBackgrounds.id, id));

  let prefs = await getFocusImmersivePrefs(db);
  if (prefs.backgroundType === "video" && prefs.backgroundId === id) {
    prefs = await saveFocusImmersivePrefs(
      { backgroundType: "wallpaper", backgroundId: "preset-1" },
      db,
    );
  }

  return { deleted: true, prefs };
}

export async function invalidateBilibiliVideoCache(dbOverride?: DB): Promise<number> {
  const db = dbOverride ?? (await getDb());
  const updated = await db
    .update(schema.focusVideoBackgrounds)
    .set({
      videoStreamUrl: null,
      audioStreamUrl: null,
      streamVariants: null,
      streamQuality: null,
      streamExpiresAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.focusVideoBackgrounds.platform, "bilibili"))
    .returning({ id: schema.focusVideoBackgrounds.id });
  return updated.length;
}

export async function getFocusImmersiveState(dbOverride?: DB): Promise<FocusImmersiveState> {
  const db = dbOverride ?? (await getDb());
  const [prefs, wpData, videoData, apiKey, biliCookie] = await Promise.all([
    getFocusImmersivePrefs(db),
    listFocusWallpapers(db),
    listFocusVideos(db),
    getTikHubApiKey(db),
    getBilibiliCookie(db),
  ]);

  return {
    prefs,
    wallpapers: wpData.wallpapers,
    customWallpaperCount: wpData.customCount,
    maxCustomWallpapers: wpData.maxCustomCount,
    presets: videoData.presets,
    history: videoData.history,
    tikhubConfigured: Boolean(apiKey),
    bilibiliCookieConfigured: Boolean(biliCookie),
  };
}
