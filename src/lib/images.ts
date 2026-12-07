/**
 * Remote artwork is loaded through the app's own image cache so devices that
 * cannot reach Bangumi / TMDB / Steam CDNs still see covers. Only known image
 * hosts are proxied; anything else keeps its original URL.
 */
const PROXY_HOSTS = new Set([
  "image.tmdb.org",
  "lain.bgm.tv",
  "covers.openlibrary.org",
  "books.google.com",
  "books.googleusercontent.com",
  "cdn.cloudflare.steamstatic.com",
  "shared.akamai.steamstatic.com",
  "cdn.akamai.steamstatic.com",
  "avatars.steamstatic.com",
  "avatars.akamai.steamstatic.com",
  "media.steampowered.com",
  "images.igdb.com",
]);

export function isProxyableImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && PROXY_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function imageSrc(value?: string | null): string | undefined {
  if (!value) return undefined;
  if (!isProxyableImageUrl(value)) return value;
  return `/api/image?url=${encodeURIComponent(value)}`;
}
