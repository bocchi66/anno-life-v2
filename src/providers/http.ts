import { ProxyAgent, fetch as undiciFetch, type Dispatcher } from "undici";

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly provider?: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

const DEFAULT_TIMEOUT = 12_000;

/** Optional outbound proxy for deployments where TMDB / Bangumi are blocked. */
let proxyCache: { url: string; dispatcher: Dispatcher } | undefined;

function noProxy(url: string): boolean {
  const raw = process.env.NO_PROXY || process.env.no_proxy;
  if (!raw) return false;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return raw.split(",").some((entry) => {
    const value = entry.trim().toLowerCase().replace(/^\./, "");
    if (!value) return false;
    if (value === "*") return true;
    return host === value || host.endsWith(`.${value}`);
  });
}

function proxyFor(url: string): Dispatcher | undefined {
  if (noProxy(url)) return undefined;
  const raw = (
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    process.env.https_proxy ||
    process.env.http_proxy ||
    ""
  ).trim();
  if (!raw) return undefined;
  if (proxyCache?.url === raw) return proxyCache.dispatcher;
  try {
    const dispatcher = new ProxyAgent(raw);
    proxyCache = { url: raw, dispatcher };
    return dispatcher;
  } catch {
    return undefined;
  }
}

export async function providerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const requestInit: RequestInit = { cache: "no-store", ...init };
  const dispatcher = proxyFor(url);
  return dispatcher
    ? (undiciFetch(
        url,
        { ...requestInit, dispatcher } as Parameters<typeof undiciFetch>[1],
      ) as unknown as Promise<Response>)
    : fetch(url, requestInit);
}

export interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  provider?: string;
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT, retries = 2, provider, ...init } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await providerFetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });

      if (response.status === 429 || response.status >= 500) {
        throw new ProviderError(`上游返回 ${response.status}`, response.status, provider);
      }
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new ProviderError(
          `上游返回 ${response.status}${text ? `：${text.slice(0, 160)}` : ""}`,
          response.status,
          provider,
        );
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      const status = error instanceof ProviderError ? error.status : undefined;
      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
    }
  }

  if (lastError instanceof ProviderError) throw lastError;
  const detail =
    lastError instanceof Error
      ? (() => {
          const cause = (lastError as Error & { cause?: unknown }).cause;
          if (cause instanceof Error && cause.message) return `${lastError.message} (${cause.message})`;
          if (typeof cause === "string" && cause) return `${lastError.message} (${cause})`;
          return lastError.message;
        })()
      : "网络请求失败";
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    // keep the original message for malformed URLs
  }
  throw new ProviderError(
    host ? `请求 ${host} 失败：${detail}` : detail,
    undefined,
    provider,
  );
}

export function toISODate(value?: string | null): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

export function yearOfDate(value?: string | null): number | undefined {
  const iso = toISODate(value);
  return iso ? Number(iso.slice(0, 4)) : undefined;
}
