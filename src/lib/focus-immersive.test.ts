import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { FocusServiceError } from "@/lib/focus";
import {
  FOCUS_MAX_CUSTOM_WALLPAPERS,
  PRESET_VIDEOS,
  computeAudioSyncTarget,
  computeEmbedBoxSize,
  extractYouTubeVideoId,
  isAutoplayNotAllowedError,
  isStreamCacheFresh,
  normalizeFocusImmersivePrefs,
  parseVideoSourceInput,
  resolveEffectiveVideoFit,
  resolveUnmuteVolume,
  selectQualityVariant,
} from "@/lib/focus-immersive";
import {
  deleteFocusVideo,
  deleteFocusWallpaper,
  ensurePresetVideosSeeded,
  invalidateBilibiliVideoCache,
  listFocusVideos,
  listFocusWallpapers,
  resolvePlayableFocusVideo,
  uploadFocusWallpaper,
} from "@/lib/focus-immersive-server";
import { getFocusImmersivePrefs, saveFocusImmersivePrefs } from "@/lib/settings";
import {
  expandBilibiliMirrorCandidates,
  isAllowedMediaProxyUrl,
  isPrivateOrReservedIp,
  mergeBilibiliCookieWithBuvid,
  normalizeBilibiliCookie,
  parseBilibiliExpiry,
  pickBilibiliAudioUrls,
  rankBilibiliStreamUrls,
  resolveSafeMediaContentType,
} from "@/lib/tikhub";

const PNG_1X1_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

describe("focus-immersive input parsing & SSRF whitelist", () => {
  it("parses all 6 system preset inputs including noisy Douyin share text", () => {
    const parsed = PRESET_VIDEOS.map((p) => ({
      key: p.presetKey,
      ...parseVideoSourceInput(p.rawInput),
    }));

    expect(parsed.find((p) => p.key === "preset-bili-1")).toMatchObject({
      platform: "bilibili",
      videoId: "BV1F14y1T75n",
      canonicalKey: "bilibili:BV1F14y1T75n",
    });
    expect(parsed.find((p) => p.key === "preset-bili-2")).toMatchObject({
      platform: "bilibili",
      videoId: "BV1X3411Q7Aa",
      canonicalKey: "bilibili:BV1X3411Q7Aa",
    });
    expect(parsed.find((p) => p.key === "preset-bili-3")).toMatchObject({
      platform: "bilibili",
      videoId: "BV1wt411D7x5",
      canonicalKey: "bilibili:BV1wt411D7x5",
    });
    expect(parsed.find((p) => p.key === "preset-dy-1")).toMatchObject({
      platform: "douyin",
      sourceUrl: "https://v.douyin.com/bTxb8Q4oBEQ/",
      canonicalKey: "douyin:share:bTxb8Q4oBEQ",
    });
    expect(parsed.find((p) => p.key === "preset-dy-2")).toMatchObject({
      platform: "douyin",
      sourceUrl: "https://v.douyin.com/plFidA_h9wo/",
      canonicalKey: "douyin:share:plFidA_h9wo",
    });
    expect(parsed.find((p) => p.key === "preset-yt-1")).toMatchObject({
      platform: "youtube",
      videoId: "SgEQrUIKJ6Y",
      canonicalKey: "youtube:SgEQrUIKJ6Y",
    });
  });

  it("supports youtu.be, shorts, douyin long links, and rejects unsupported hosts", () => {
    expect(parseVideoSourceInput("https://youtu.be/dQw4w9WgXcQ?t=12")).toMatchObject({
      platform: "youtube",
      videoId: "dQw4w9WgXcQ",
      canonicalKey: "youtube:dQw4w9WgXcQ",
    });
    expect(parseVideoSourceInput("https://www.youtube.com/shorts/SgEQrUIKJ6Y")).toMatchObject({
      platform: "youtube",
      videoId: "SgEQrUIKJ6Y",
    });
    expect(parseVideoSourceInput("https://www.douyin.com/video/7643769563074563374")).toMatchObject({
      platform: "douyin",
      videoId: "7643769563074563374",
      canonicalKey: "douyin:aweme:7643769563074563374",
    });
    expect(() => parseVideoSourceInput("https://example.com/video.mp4")).toThrow();
    expect(() => parseVideoSourceInput("没有链接的纯文本")).toThrow();
  });

  it("enforces strict CDN host whitelist and rejects private/loopback URLs", () => {
    expect(
      isAllowedMediaProxyUrl(
        "https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo.m4s",
        "bilibili",
      ),
    ).toBe(true);
    expect(
      isAllowedMediaProxyUrl(
        "https://v5-dy-ov-experiment.zjcdn.com/video/tos/cn/demo.mp4",
        "douyin",
      ),
    ).toBe(true);
    expect(
      isAllowedMediaProxyUrl("https://rr3---sn-demo.googlevideo.com/videoplayback", "youtube"),
    ).toBe(true);

    expect(isAllowedMediaProxyUrl("http://127.0.0.1:3100/secret", "bilibili")).toBe(false);
    expect(isAllowedMediaProxyUrl("http://169.254.169.254/latest/meta-data", "youtube")).toBe(false);
    expect(isAllowedMediaProxyUrl("https://localhost/evil.mp4", "douyin")).toBe(false);
    expect(isAllowedMediaProxyUrl("https://evil.example.com/demo.mp4", "bilibili")).toBe(false);

    // Redirect target SSRF IP checks (including IPv4-mapped IPv6 & cloud metadata)
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("223.5.5.5")).toBe(false);
    expect(isPrivateOrReservedIp("119.29.29.29")).toBe(false);

    // Upstream Content-Type normalization (Bilibili domestic CDN octet-stream -> video/mp4 or audio/mp4)
    expect(resolveSafeMediaContentType("application/octet-stream", "video")).toBe("video/mp4");
    expect(resolveSafeMediaContentType("application/octet-stream", "audio")).toBe("audio/mp4");
    expect(resolveSafeMediaContentType(null, "video")).toBe("video/mp4");
    expect(resolveSafeMediaContentType("video/webm; codecs=vp9", "video")).toBe("video/webm; codecs=vp9");
    expect(resolveSafeMediaContentType("audio/mp4", "audio")).toBe("audio/mp4");

    // Bilibili CDN ranking prefers domestic UPOS mirror over mcdn/akamai and keeps backups
    const ranked = rankBilibiliStreamUrls({
      baseUrl: "https://upos-hz-mirrorakam.akamaized.net/test.m4s",
      backupUrl: [
        "https://xy123.mcdn.bilivideo.cn:486/test.m4s",
        "http://upos-sz-mirrorcos.bilivideo.com/test.m4s",
        "https://upos-sz-mirrorhw.bilivideo.com/test.m4s",
      ],
    });
    expect(ranked[0]).toBe("https://upos-sz-mirrorcos.bilivideo.com/test.m4s");
    expect(ranked[1]).toBe("https://upos-sz-mirrorhw.bilivideo.com/test.m4s");
    expect(ranked[ranked.length - 1]).toBe("https://upos-hz-mirrorakam.akamaized.net/test.m4s");
    expect(ranked).toHaveLength(4);

    // Bilibili cookie + buvid3 merging & playurlv3 deadline expiry parsing
    expect(mergeBilibiliCookieWithBuvid("", { b3: "B3TEST", b4: "B4TEST" })).toBe(
      "buvid3=B3TEST; buvid4=B4TEST",
    );
    expect(mergeBilibiliCookieWithBuvid("SESSDATA=abc123;", { b3: "B3TEST" })).toBe(
      "SESSDATA=abc123; buvid3=B3TEST",
    );
    expect(
      mergeBilibiliCookieWithBuvid("SESSDATA=abc123; buvid3=EXISTING", { b3: "B3TEST" }),
    ).toBe("SESSDATA=abc123; buvid3=EXISTING");

    const deadlineTs = 1_800_000_000;
    const expFromDeadline = parseBilibiliExpiry(
      `https://upos-sz-mirrorcos.bilivideo.com/v.m4s?e=encryptedString&deadline=${deadlineTs}`,
    );
    expect(expFromDeadline.getTime()).toBe((deadlineTs - 600) * 1000);
    const expFromLegacyE = parseBilibiliExpiry(
      `https://upos-sz-mirrorcos.bilivideo.com/v.m4s?e=${deadlineTs}`,
    );
    expect(expFromLegacyE.getTime()).toBe((deadlineTs - 600) * 1000);

    // Expanding legacy overseas/akamai Bilibili UPOS URLs derives domestic reliable mirrors preserving query
    const expanded = expandBilibiliMirrorCandidates([
      "https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
      "https://upos-hz-mirrorakam.akamaized.net/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
    ]);
    expect(expanded.slice(0, 3)).toEqual([
      "https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
      "https://upos-sz-mirrorali.bilivideo.com/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
      "https://upos-sz-mirrorhw.bilivideo.com/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
    ]);
    expect(expanded).toContain(
      "https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
    );
    expect(expanded[expanded.length - 1]).toBe(
      "https://upos-hz-mirrorakam.akamaized.net/upgcxcode/12/34/test.m4s?upsig=abc&deadline=1800000000",
    );

    const nonUpos = expandBilibiliMirrorCandidates([
      "https://upos-sz-mirrorcos.bilivideo.com/v.m4s",
      "https://xy123.mcdn.bilivideo.cn:486/pcdn/test.m4s",
    ]);
    expect(nonUpos).toContain("https://xy123.mcdn.bilivideo.cn:486/pcdn/test.m4s");

    // Bilibili AAC audio track preference: skips Dolby/FLAC, prefers UPOS mirror over mcdn, includes lower bitrate AAC fallbacks
    const pickedAudio = pickBilibiliAudioUrls([
      {
        id: 30250,
        codecs: "ec-3",
        bandwidth: 500000,
        baseUrl: "https://upos-sz-mirrorcos.bilivideo.com/dolby.m4s",
      },
      {
        id: 30251,
        codecs: "fLaC",
        bandwidth: 900000,
        baseUrl: "https://upos-sz-mirrorcos.bilivideo.com/flac.m4s",
      },
      {
        id: 30280,
        codecs: "mp4a.40.2",
        bandwidth: 210000,
        baseUrl: "https://xy116x.mcdn.bilivideo.cn:8082/hi-aac.m4s",
      },
      {
        id: 30232,
        codecs: "mp4a.40.2",
        bandwidth: 132000,
        baseUrl: "https://upos-sz-mirrorcos.bilivideo.com/mid-aac.m4s",
      },
      {
        id: 30216,
        codecs: "mp4a.40.5",
        bandwidth: 60000,
        baseUrl: "https://upos-sz-mirrorbd.bilivideo.com/low-aac.m4s",
      },
    ]);
    expect(pickedAudio.primary).toBe("https://upos-sz-mirrorcos.bilivideo.com/mid-aac.m4s");
    expect(pickedAudio.backups).toContain("https://upos-sz-mirrorbd.bilivideo.com/low-aac.m4s");
    expect(pickedAudio.backups).toContain("https://xy116x.mcdn.bilivideo.cn:8082/hi-aac.m4s");
    expect(pickedAudio.backups.some((u) => u.includes("dolby") || u.includes("flac"))).toBe(false);
  });

  it("clamps immersive prefs including widget layout/quality and checks stream cache freshness", () => {
    expect(
      normalizeFocusImmersivePrefs({
        backgroundType: "video",
        backgroundId: "abc",
        dimOpacity: 200,
        blurPx: -5,
        volume: 150,
        muted: "yes",
        preferredQuality: "720p",
        widgetScale: 999,
        widgetPosX: 2,
        widgetPosY: 99,
        widgetGlass: true,
        widgetGlassOpacity: 95,
        videoFitMode: "ambient",
      }),
    ).toEqual({
      backgroundType: "video",
      backgroundId: "abc",
      dimOpacity: 85,
      blurPx: 0,
      volume: 100,
      muted: false,
      preferredQuality: "720p",
      widgetScale: 150,
      widgetPosX: 10,
      widgetPosY: 86,
      widgetGlass: true,
      widgetGlassOpacity: 80,
      videoFitMode: "ambient",
    });

    expect(
      normalizeFocusImmersivePrefs({ widgetGlass: "true", widgetGlassOpacity: 3, videoFitMode: "weird" })
        .videoFitMode,
    ).toBe("smart");
    expect(
      normalizeFocusImmersivePrefs({ widgetGlass: "true", widgetGlassOpacity: 3 }).widgetGlassOpacity,
    ).toBe(10);

    // Smart adaptive portrait/landscape video fit resolution
    expect(resolveEffectiveVideoFit("smart", 1080, 1920, 1920, 1080)).toBe("ambient");
    expect(resolveEffectiveVideoFit("smart", 1920, 1080, 1920, 1080)).toBe("cover");
    expect(resolveEffectiveVideoFit("smart", 1080, 1920, 390, 844)).toBe("cover");
    expect(resolveEffectiveVideoFit("smart", 0, 0, 1920, 1080)).toBe("cover");
    expect(resolveEffectiveVideoFit("cover", 1080, 1920, 1920, 1080)).toBe("cover");
    expect(resolveEffectiveVideoFit("contain", 1920, 1080, 1920, 1080)).toBe("contain");
    expect(resolveEffectiveVideoFit("ambient", 1920, 1080, 1920, 1080)).toBe("ambient");

    // Bilibili Cookie normalization
    expect(normalizeBilibiliCookie("raw_sessdata_token_value")).toBe("SESSDATA=raw_sessdata_token_value");
    expect(normalizeBilibiliCookie("Cookie: SESSDATA=abc; bili_jct=def")).toBe(
      "SESSDATA=abc; bili_jct=def",
    );
    expect(normalizeBilibiliCookie(' "SESSDATA=abc123" ')).toBe("SESSDATA=abc123");
    expect(normalizeBilibiliCookie("   ")).toBe("");

    const variants = [
      { key: "360p", label: "360P", height: 360 },
      { key: "480p", label: "480P", height: 480 },
      { key: "1080p", label: "1080P", height: 1080 },
    ];
    expect(selectQualityVariant(variants, "auto")?.key).toBe("1080p");
    expect(selectQualityVariant(variants, "720p")?.key).toBe("480p");
    expect(selectQualityVariant(variants, "360p")?.key).toBe("360p");
    expect(selectQualityVariant(variants, "240p")?.key).toBe("360p");

    const now = Date.UTC(2027, 0, 2, 12, 0, 0);
    expect(isStreamCacheFresh(true, new Date(now + 10 * 60_000), now)).toBe(true);
    expect(isStreamCacheFresh(true, new Date(now + 3 * 60_000), now)).toBe(false);
    expect(isStreamCacheFresh(false, new Date(now + 60 * 60_000), now)).toBe(false);

    // Autoplay error classification & unmute volume recovery
    expect(isAutoplayNotAllowedError({ name: "NotAllowedError" })).toBe(true);
    expect(isAutoplayNotAllowedError({ name: "AbortError" })).toBe(false);
    expect(isAutoplayNotAllowedError(new Error("network failed"))).toBe(false);
    expect(isAutoplayNotAllowedError(null)).toBe(false);

    expect(resolveUnmuteVolume(40, 80)).toBe(40);
    expect(resolveUnmuteVolume(0, 72)).toBe(72);
    expect(resolveUnmuteVolume(0, 0)).toBe(65);
    expect(resolveUnmuteVolume(140, 50)).toBe(100);

    // Audio sync drift threshold (avoids infinite seek <-> canplay loops when already in sync)
    expect(computeAudioSyncTarget(10.4, 10.0, 120, 0.75)).toBeNull();
    expect(computeAudioSyncTarget(10.75, 10.0, 120, 0.75)).toBeNull();
    expect(computeAudioSyncTarget(12.5, 10.0, 120, 0.75)).toBe(12.5);
    expect(computeAudioSyncTarget(125.0, 1.0, 120, 0.75)).toBe(5.0);
    expect(computeAudioSyncTarget(5.0, 1.0, Number.NaN, 0.75)).toBeNull();
    expect(computeAudioSyncTarget(5.0, 1.0, 0, 0.75)).toBeNull();
  });

  it("extracts YouTube video IDs and computes iframe embed box sizes across aspect ratios", () => {
    expect(extractYouTubeVideoId("youtube:SgEQrUIKJ6Y", null)).toBe("SgEQrUIKJ6Y");
    expect(extractYouTubeVideoId(null, "https://www.youtube.com/watch?v=SgEQrUIKJ6Y")).toBe(
      "SgEQrUIKJ6Y",
    );
    expect(extractYouTubeVideoId(null, "https://youtu.be/dQw4w9WgXcQ?t=5")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId(null, "https://www.youtube.com/shorts/SgEQrUIKJ6Y")).toBe(
      "SgEQrUIKJ6Y",
    );
    expect(extractYouTubeVideoId("bilibili:BV1F14y1T75n", "https://www.bilibili.com/video/BV1F14y1T75n/")).toBeNull();

    // 16:9 landscape on 1920x1080 desktop
    expect(computeEmbedBoxSize("cover", 16, 9, 1920, 1080)).toEqual({
      width: 1922,
      height: 1082,
    });
    expect(computeEmbedBoxSize("ambient", 16, 9, 1920, 1080)).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(computeEmbedBoxSize("contain", 16, 9, 1920, 1080)).toEqual({
      width: 1920,
      height: 1080,
    });

    // Ultrawide 2560x1080 desktop with 16:9 landscape video
    expect(computeEmbedBoxSize("cover", 16, 9, 2560, 1080)).toEqual({
      width: 2562,
      height: 1442,
    });
    expect(computeEmbedBoxSize("contain", 16, 9, 2560, 1080)).toEqual({
      width: 1920,
      height: 1080,
    });

    // Portrait 9:16 Shorts on 1920x1080 desktop
    expect(computeEmbedBoxSize("ambient", 9, 16, 1920, 1080)).toEqual({
      width: 607,
      height: 1080,
    });
    expect(computeEmbedBoxSize("cover", 9, 16, 1920, 1080)).toEqual({
      width: 1922,
      height: 3416,
    });
  });

  it("ships complete default metadata and existing local covers for all 6 preset videos", async () => {
    for (const preset of PRESET_VIDEOS) {
      expect(preset.defaultTitle.trim().length).toBeGreaterThan(0);
      expect(preset.defaultAuthor.trim().length).toBeGreaterThan(0);
      expect(preset.defaultDurationSec).toBeGreaterThan(0);
      expect(preset.defaultCoverUrl.startsWith("/wallpapers/covers/")).toBe(true);

      const diskPath = path.join(process.cwd(), "public", preset.defaultCoverUrl.replace(/^\//, ""));
      const stat = await fs.stat(diskPath);
      expect(stat.size).toBeGreaterThan(1024);
    }
  });
});

describe("focus-immersive DB service (wallpapers & video cache)", () => {
  let client: PGlite;
  let db: DB;
  let tmpUploadsDir: string;
  let prevUploadsDir: string | undefined;

  beforeAll(async () => {
    prevUploadsDir = process.env.UPLOADS_DIR;
    tmpUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), "anon-focus-wp-"));
    process.env.UPLOADS_DIR = tmpUploadsDir;

    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
    if (prevUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR;
    } else {
      process.env.UPLOADS_DIR = prevUploadsDir;
    }
    await fs.rm(tmpUploadsDir, { recursive: true, force: true }).catch(() => {});
  });

  it("seeds 6 system preset videos with complete metadata, backfills legacy rows, and protects presets", async () => {
    // Insert a legacy preset row missing author, durationSec, and local cover
    await db.insert(schema.focusVideoBackgrounds).values({
      presetKey: PRESET_VIDEOS[0].presetKey,
      isPreset: true,
      platform: "bilibili",
      canonicalKey: "bilibili:BV1F14y1T75n",
      sourceUrl: PRESET_VIDEOS[0].sourceUrl,
      rawInput: PRESET_VIDEOS[0].rawInput,
      title: "旧标题占位",
      author: null,
      coverUrl: null,
      durationSec: null,
    });

    await ensurePresetVideosSeeded(db);
    await ensurePresetVideosSeeded(db);

    const { presets, history } = await listFocusVideos(db);
    expect(presets).toHaveLength(6);
    expect(history).toHaveLength(0);
    expect(presets.map((p) => p.presetKey)).toEqual(PRESET_VIDEOS.map((p) => p.presetKey));
    for (const p of presets) {
      expect(p.author).toBeTruthy();
      expect(p.durationSec).toBeGreaterThan(0);
      expect(p.coverUrl).toMatch(/^\/wallpapers\/covers\//);
    }

    // YouTube preset works directly via official IFrame Player without requiring a TikHub API Key
    const ytPreset = presets.find((p) => p.presetKey === "preset-yt-1");
    expect(ytPreset).toBeDefined();
    expect(ytPreset?.hasValidStream).toBe(true);
    const ytPlay = await resolvePlayableFocusVideo(ytPreset!.id, { db });
    expect(ytPlay.video.hasValidStream).toBe(true);
    expect(ytPlay.playback.youtubeVideoId).toBe("SgEQrUIKJ6Y");
    expect(ytPlay.playback.directVideoUrl).toBeNull();
    expect(ytPlay.playback.directAudioUrl).toBeNull();

    await expect(deleteFocusVideo(presets[0].id, db)).rejects.toMatchObject({
      code: "PRESET_IMMUTABLE",
      status: 400,
    });
  });

  it("enforces max 6 custom wallpapers, deletes safely, and falls back active pref", async () => {
    const uploadedIds: string[] = [];
    for (let i = 1; i <= FOCUS_MAX_CUSTOM_WALLPAPERS; i += 1) {
      const wp = await uploadFocusWallpaper(
        { buffer: PNG_1X1_BUFFER, filename: `wall-${i}.png` },
        db,
      );
      uploadedIds.push(wp.id);
    }

    await expect(
      uploadFocusWallpaper({ buffer: PNG_1X1_BUFFER, filename: "wall-7.png" }, db),
    ).rejects.toThrowError(FocusServiceError);

    // Non-wallpaper attachment cannot be deleted via focus wallpaper endpoint
    const [memoAtt] = await db
      .insert(schema.attachments)
      .values({
        filename: "memo.png",
        mimeType: "image/png",
        sizeBytes: 12,
        storagePath: "2027/01/non-wp.png",
        entityType: "memo",
      })
      .returning();
    await expect(deleteFocusWallpaper(memoAtt.id, db)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Select custom wallpaper #1 in prefs, delete it, and verify automatic fallback to preset-1
    await saveFocusImmersivePrefs(
      { backgroundType: "wallpaper", backgroundId: uploadedIds[0] },
      db,
    );
    const delRes = await deleteFocusWallpaper(uploadedIds[0], db);
    expect(delRes.deleted).toBe(true);
    expect(delRes.prefs.backgroundId).toBe("preset-1");

    const listAfter = await listFocusWallpapers(db);
    expect(listAfter.customCount).toBe(5);
    expect(listAfter.wallpapers).toHaveLength(3 + 5);
  });

  it("reuses fresh multi-quality cached video stream without TikHub calls and cleans up deleted history", async () => {
    const future = new Date(Date.now() + 45 * 60_000);
    const [inserted] = await db
      .insert(schema.focusVideoBackgrounds)
      .values({
        isPreset: false,
        platform: "douyin",
        canonicalKey: "douyin:aweme:999000111",
        sourceUrl: "https://www.douyin.com/video/999000111",
        title: "测试山林白噪音",
        author: "测试作者",
        videoStreamUrl: "https://v5-dy-ov-experiment.zjcdn.com/test/1080p.mp4",
        audioStreamUrl: null,
        streamVariants: [
          {
            key: "1080p",
            label: "1080P",
            height: 1080,
            bandwidth: 2000000,
            videoUrl: "https://v5-dy-ov-experiment.zjcdn.com/test/1080p.mp4",
            audioUrl: null,
          },
          {
            key: "720p",
            label: "720P",
            height: 720,
            bandwidth: 1000000,
            videoUrl: "https://v5-dy-ov-experiment.zjcdn.com/test/720p.mp4",
            audioUrl: null,
          },
        ],
        streamQuality: "1080P",
        streamExpiresAt: future,
        lastParsedAt: new Date(),
      })
      .returning();

    const playedAuto = await resolvePlayableFocusVideo(inserted.id, { db });
    expect(playedAuto.video.hasValidStream).toBe(true);
    expect(playedAuto.video.availableQualities.map((q) => q.key)).toEqual(["1080p", "720p"]);
    expect(playedAuto.playback.qualityKey).toBe("1080p");
    expect(playedAuto.playback.proxyVideoUrl).toContain("quality=1080p");
    expect(playedAuto.playback.directVideoUrl).toBeNull();

    const played720 = await resolvePlayableFocusVideo(inserted.id, {
      quality: "720p",
      db,
    });
    expect(played720.playback.qualityKey).toBe("720p");
    expect(played720.playback.streamQuality).toBe("720P");
    expect(played720.playback.proxyVideoUrl).toContain("quality=720p");

    await saveFocusImmersivePrefs(
      { backgroundType: "video", backgroundId: inserted.id },
      db,
    );

    // Invalidating Bilibili cache clears Bilibili streams without touching Douyin cache
    await db.insert(schema.focusVideoBackgrounds).values({
      isPreset: false,
      platform: "bilibili",
      canonicalKey: "bilibili:BV1testCache",
      sourceUrl: "https://www.bilibili.com/video/BV1testCache/",
      title: "B站缓存测试",
      videoStreamUrl: "https://upos-sz-mirrorcosov.bilivideo.com/test/480p.m4s",
      streamQuality: "480P",
      streamExpiresAt: future,
      lastParsedAt: new Date(),
    });
    const clearedBili = await invalidateBilibiliVideoCache(db);
    expect(clearedBili).toBeGreaterThanOrEqual(1);
    const afterBiliCheck = await resolvePlayableFocusVideo(inserted.id, { db });
    expect(afterBiliCheck.video.hasValidStream).toBe(true);
    const { history: histAfter } = await listFocusVideos(db);
    const clearedRow = histAfter.find((v) => v.sourceUrl.includes("BV1testCache"));
    expect(clearedRow?.hasValidStream).toBe(false);

    const delRes = await deleteFocusVideo(inserted.id, db);
    expect(delRes.deleted).toBe(true);
    expect(delRes.prefs.backgroundType).toBe("wallpaper");
    expect(delRes.prefs.backgroundId).toBe("preset-1");
    expect((await getFocusImmersivePrefs(db)).backgroundId).toBe("preset-1");
  });
});
