import { lookup } from "node:dns/promises";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { FocusVideoPlatform } from "@/lib/focus-immersive";
import { rejectRevokedSession } from "@/lib/session";
import {
  expandBilibiliMirrorCandidates,
  getMediaProxyHeaders,
  isAllowedMediaProxyUrl,
  isPrivateOrReservedIp,
  resolveSafeMediaContentType,
} from "@/lib/tikhub";
import { isUuid } from "@/lib/validation";
import { providerFetch } from "@/providers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REDIRECT_HOPS = 4;
const CONNECT_TIMEOUT_MS = 10_000;

class DisallowedMediaRedirectError extends Error {
  constructor(message = "Disallowed media redirect") {
    super(message);
    this.name = "DisallowedMediaRedirectError";
  }
}

function isLocalOrPrivateLiteralHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!lower || lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower) || lower.includes(":")) {
    return isPrivateOrReservedIp(lower);
  }
  return false;
}

async function isSafeRedirectTarget(
  rawUrl: string,
  platform: FocusVideoPlatform,
): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return false;
  }
  if (isAllowedMediaProxyUrl(rawUrl, platform)) {
    return true;
  }
  if (isLocalOrPrivateLiteralHost(u.hostname)) {
    return false;
  }

  const hasOutboundProxy = Boolean(
    (
      process.env.HTTPS_PROXY ||
      process.env.HTTP_PROXY ||
      process.env.https_proxy ||
      process.env.http_proxy ||
      ""
    ).trim(),
  );
  if (hasOutboundProxy) {
    return true;
  }

  try {
    const cleanHost = u.hostname.replace(/^\[|\]$/g, "");
    const addrs = await lookup(cleanHost, { all: true });
    if (addrs.length === 0 || addrs.some((entry) => isPrivateOrReservedIp(entry.address))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  platform: FocusVideoPlatform,
  headers: Record<string, string>,
  clientSignal: AbortSignal,
): Promise<Response> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    if (clientSignal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    const hopController = new AbortController();
    const onClientAbort = () => hopController.abort(clientSignal.reason);
    clientSignal.addEventListener("abort", onClientAbort, { once: true });
    const connectTimer = setTimeout(() => {
      hopController.abort(new Error("Upstream connect timeout"));
    }, CONNECT_TIMEOUT_MS);

    let response: Response;
    try {
      response = await providerFetch(currentUrl, {
        method: "GET",
        headers,
        redirect: "manual",
        signal: hopController.signal,
      });
    } catch (error) {
      clearTimeout(connectTimer);
      clientSignal.removeEventListener("abort", onClientAbort);
      throw error;
    }
    clearTimeout(connectTimer);

    if (response.status >= 300 && response.status < 400) {
      clientSignal.removeEventListener("abort", onClientAbort);
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => {});
      if (!location || hop === MAX_REDIRECT_HOPS) {
        return response;
      }
      const nextUrl = new URL(location, currentUrl).toString();
      if (!(await isSafeRedirectTarget(nextUrl, platform))) {
        throw new DisallowedMediaRedirectError();
      }
      currentUrl = nextUrl;
      continue;
    }

    return response;
  }

  throw new Error("Too many redirects");
}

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

  const rawCandidates =
    track === "audio"
      ? [
          matchedVariant?.audioUrl,
          ...(matchedVariant?.backupAudioUrls ?? []),
          row.audioStreamUrl,
        ]
      : [
          matchedVariant?.videoUrl,
          ...(matchedVariant?.backupVideoUrls ?? []),
          row.videoStreamUrl,
        ];

  const candidateUrls: string[] = [];
  for (const raw of rawCandidates) {
    if (
      raw &&
      !candidateUrls.includes(raw) &&
      isAllowedMediaProxyUrl(raw, platform)
    ) {
      candidateUrls.push(raw);
    }
  }

  if (candidateUrls.length === 0) {
    return new Response("Stream unavailable", { status: 404 });
  }

  const effectiveCandidates =
    platform === "bilibili"
      ? expandBilibiliMirrorCandidates(candidateUrls).slice(0, 6)
      : candidateUrls;

  const upstreamHeaders: Record<string, string> = {
    ...getMediaProxyHeaders(platform),
  };
  const clientRange = request.headers.get("range");
  const synthesizedFullRange = !clientRange && platform === "bilibili";
  if (clientRange) {
    upstreamHeaders.range = clientRange;
  } else if (synthesizedFullRange) {
    // Some Bilibili UPOS mirror nodes (e.g. mirrorcosov) return HTTP 567 when Range header is omitted.
    upstreamHeaders.range = "bytes=0-";
  }

  let lastStatus = 502;
  let lastHost = "";
  let lastErrorMsg = "";
  const triedHosts: Array<{ host: string; status: number }> = [];

  for (const targetUrl of effectiveCandidates) {
    try {
      lastHost = new URL(targetUrl).hostname;
    } catch {
      lastHost = "";
    }

    try {
      const upstream = await fetchWithSafeRedirects(
        targetUrl,
        platform,
        upstreamHeaders,
        request.signal,
      );

      if (upstream.ok || upstream.status === 206) {
        const downgradePartialToOk = synthesizedFullRange && upstream.status === 206;
        const responseStatus = downgradePartialToOk ? 200 : upstream.status;
        const headerKeys = downgradePartialToOk
          ? ["content-length", "accept-ranges"]
          : ["content-length", "content-range", "accept-ranges"];

        const resHeaders = new Headers();
        resHeaders.set(
          "content-type",
          resolveSafeMediaContentType(upstream.headers.get("content-type"), track),
        );
        for (const headerName of headerKeys) {
          const val = upstream.headers.get(headerName);
          if (val) resHeaders.set(headerName, val);
        }
        if (!resHeaders.has("accept-ranges")) {
          resHeaders.set("accept-ranges", "bytes");
        }
        resHeaders.set("cache-control", "private, no-store");
        resHeaders.set("x-content-type-options", "nosniff");
        resHeaders.set("x-accel-buffering", "no");

        return new NextResponse(upstream.body, {
          status: responseStatus,
          headers: resHeaders,
        });
      }

      lastStatus = upstream.status;
      lastErrorMsg = `HTTP ${upstream.status}`;
      triedHosts.push({ host: lastHost, status: upstream.status });
      await upstream.body?.cancel().catch(() => {});
    } catch (error) {
      if (error instanceof DisallowedMediaRedirectError) {
        console.warn("[focus.video.stream] disallowed redirect", {
          id,
          platform,
          track,
          host: lastHost,
        });
        return new Response("Disallowed media redirect", { status: 403 });
      }
      if (request.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      lastStatus = 502;
      lastErrorMsg = error instanceof Error ? error.message : String(error);
      triedHosts.push({ host: lastHost, status: 502 });
    }
  }

  console.warn("[focus.video.stream] all candidates failed", {
    id,
    platform,
    track,
    triedCount: effectiveCandidates.length,
    triedHosts,
    lastStatus,
    lastHost,
    lastErrorMsg,
  });

  return new Response(`Upstream media error (${lastStatus})`, {
    status: lastStatus === 403 || lastStatus === 410 ? 410 : 502,
  });
}
