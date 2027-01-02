import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { FocusVideoPlatform } from "@/lib/focus-immersive";
import { rejectRevokedSession } from "@/lib/session";
import { getMediaProxyHeaders, isAllowedMediaProxyUrl } from "@/lib/tikhub";
import { isUuid } from "@/lib/validation";
import { providerFetch } from "@/providers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return new Response("Not Found", { status: 404 });
  }

  const reqUrl = new URL(request.url);
  const track = reqUrl.searchParams.get("track") === "audio" ? "audio" : "video";
  const qualityParam = reqUrl.searchParams.get("quality")?.trim();

  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.focusVideoBackgrounds)
    .where(eq(schema.focusVideoBackgrounds.id, id))
    .limit(1);

  if (!row) {
    return new Response("Not Found", { status: 404 });
  }

  const platform = row.platform as FocusVideoPlatform;
  const variants = row.streamVariants ?? [];
  const matchedVariant = qualityParam
    ? variants.find((v) => v.key.toLowerCase() === qualityParam.toLowerCase())
    : undefined;
  const targetUrl =
    track === "audio"
      ? (matchedVariant?.audioUrl ?? row.audioStreamUrl)
      : (matchedVariant?.videoUrl ?? row.videoStreamUrl);
  if (!targetUrl || !isAllowedMediaProxyUrl(targetUrl, platform)) {
    return new Response("Stream unavailable", { status: 404 });
  }

  const upstreamHeaders: Record<string, string> = {
    ...getMediaProxyHeaders(platform),
  };
  const range = request.headers.get("range");
  if (range) {
    upstreamHeaders.range = range;
  }

  try {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal.addEventListener("abort", onAbort, { once: true });

    const upstream = await providerFetch(targetUrl, {
      method: "GET",
      headers: upstreamHeaders,
      signal: controller.signal,
    });

    const finalUrl = upstream.url || targetUrl;
    if (!isAllowedMediaProxyUrl(finalUrl, platform)) {
      return new Response("Disallowed media redirect", { status: 403 });
    }

    if (!upstream.ok && upstream.status !== 206) {
      return new Response(`Upstream media error (${upstream.status})`, {
        status: upstream.status === 403 || upstream.status === 410 ? 410 : 502,
      });
    }

    const resHeaders = new Headers();
    const defaultMime = track === "audio" ? "audio/mp4" : "video/mp4";
    resHeaders.set("content-type", upstream.headers.get("content-type") || defaultMime);
    for (const headerName of ["content-length", "content-range", "accept-ranges"]) {
      const val = upstream.headers.get(headerName);
      if (val) resHeaders.set(headerName, val);
    }
    if (!resHeaders.has("accept-ranges")) {
      resHeaders.set("accept-ranges", "bytes");
    }
    resHeaders.set("cache-control", "private, no-store");
    resHeaders.set("x-content-type-options", "nosniff");

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    console.warn("[focus.video.stream]", error instanceof Error ? error.message : error);
    return new Response("Media stream proxy failed", { status: 502 });
  }
}
