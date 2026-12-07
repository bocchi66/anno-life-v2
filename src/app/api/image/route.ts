import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { isProxyableImageUrl } from "@/lib/images";
import { providerFetch } from "@/providers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;
const CACHE_CONTROL = "public, max-age=31536000, immutable";
const BLOCK_AFTER = 3;
const BLOCK_MS = 60_000;
const hostFailures = new Map<string, { failures: number; until: number }>();
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const EXT_TO_MIME: Record<string, string> = Object.fromEntries(
  Object.entries(MIME_TO_EXT).map(([mime, ext]) => [ext, mime]),
);

function cacheDir() {
  return path.resolve(process.cwd(), process.env.IMAGE_CACHE_DIR || ".data/image-cache");
}

async function findCached(hash: string): Promise<{ data: Buffer; mime: string } | null> {
  for (const [ext, mime] of Object.entries(EXT_TO_MIME)) {
    try {
      const data = await readFile(path.join(cacheDir(), `${hash}.${ext}`));
      return { data, mime };
    } catch {
      // try the next extension
    }
  }
  return null;
}

function imageResponse(data: Buffer, mime: string) {
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": mime,
      "content-length": String(data.byteLength),
      "cache-control": CACHE_CONTROL,
      "x-content-type-options": "nosniff",
    },
  });
}

function hostOf(value: string) {
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
}

function blocked(host: string) {
  const state = hostFailures.get(host);
  if (!state) return false;
  if (state.until > 0 && state.until <= Date.now()) {
    hostFailures.delete(host);
    return false;
  }
  return state.until > Date.now();
}

function noteFailure(host: string) {
  const state = hostFailures.get(host) ?? { failures: 0, until: 0 };
  state.failures += 1;
  if (state.failures >= BLOCK_AFTER) state.until = Date.now() + BLOCK_MS;
  hostFailures.set(host, state);
}

function noteSuccess(host: string) {
  hostFailures.delete(host);
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url")?.trim();
  if (!raw || raw.length > 2048 || !isProxyableImageUrl(raw)) {
    return new Response("Invalid image URL", { status: 400 });
  }

  const hash = createHash("sha256").update(raw).digest("hex");
  const cached = await findCached(hash);
  if (cached) return imageResponse(cached.data, cached.mime);

  const host = hostOf(raw);
  if (blocked(host)) return new Response("Image host temporarily unavailable", { status: 502 });

  try {
    const upstream = await providerFetch(raw, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "user-agent": "anon-life/0.2 (personal self-hosted)",
        accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
        referer: "https://bgm.tv/",
      },
    });
    if (!upstream.ok) {
      if (upstream.status >= 500 || upstream.status === 429) {
        noteFailure(host);
      }
      return new Response("Image upstream error", { status: 502 });
    }

    const finalUrl = upstream.url || raw;
    if (!isProxyableImageUrl(finalUrl)) {
      noteFailure(host);
      return new Response("Image redirect rejected", { status: 502 });
    }

    const mime = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = MIME_TO_EXT[mime];
    if (!ext) return new Response("Unsupported image type", { status: 415 });

    const length = Number(upstream.headers.get("content-length"));
    if (Number.isFinite(length) && length > MAX_BYTES) {
      return new Response("Image too large", { status: 413 });
    }
    const data = Buffer.from(await upstream.arrayBuffer());
    if (data.byteLength > MAX_BYTES) return new Response("Image too large", { status: 413 });

    const dir = cacheDir();
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${hash}.${ext}`);
    const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, data);
      await rename(tmp, file);
    } catch {
      await unlink(tmp).catch(() => undefined);
      // Another request may have written it first, or the cache is read-only.
    }

    noteSuccess(host);
    return imageResponse(data, mime);
  } catch (error) {
    noteFailure(host);
    console.warn("[image.cache]", (error as Error).message);
    return new Response("Image fetch failed", { status: 502 });
  }
}
