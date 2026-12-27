import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  ...(process.env.NEXT_OUTPUT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  reactStrictMode: true,
  serverExternalPackages: ["pg", "@electric-sql/pglite", "undici"],
  experimental: {
    serverActions: { bodySizeLimit: "8mb" },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: "lain.bgm.tv" },
      { protocol: "https", hostname: "covers.openlibrary.org" },
      { protocol: "https", hostname: "books.google.com" },
      { protocol: "https", hostname: "books.googleusercontent.com" },
      { protocol: "https", hostname: "cdn.cloudflare.steamstatic.com" },
      { protocol: "https", hostname: "shared.akamai.steamstatic.com" },
      { protocol: "https", hostname: "images.igdb.com" },
    ],
  },
  async redirects() {
    return [
      { source: "/games", destination: "/archive/games", permanent: false },
      { source: "/games/:itemId", destination: "/archive/games/:itemId", permanent: false },
      { source: "/movies", destination: "/archive/movies", permanent: false },
      { source: "/movies/:itemId", destination: "/archive/movies/:itemId", permanent: false },
      { source: "/anime", destination: "/archive/anime", permanent: false },
      { source: "/anime/:itemId", destination: "/archive/anime/:itemId", permanent: false },
      { source: "/books", destination: "/archive/books", permanent: false },
      { source: "/books/:itemId", destination: "/archive/books/:itemId", permanent: false },
      { source: "/timeline", destination: "/archive/timeline", permanent: false },
      { source: "/stats", destination: "/archive/stats", permanent: false },
      { source: "/stats/:year", destination: "/archive/stats/:year", permanent: false },
      { source: "/collections", destination: "/archive/collections", permanent: false },
      { source: "/collections/:id", destination: "/archive/collections/:id", permanent: false },
      { source: "/search", destination: "/archive/search", permanent: false },
      { source: "/import", destination: "/archive/import", permanent: false },
    ];
  },
};

export default nextConfig;
