/**
 * Minimal end-to-end smoke test.
 * Requires a running server and a local Chromium build (Edge on Windows or
 * Chrome), because it drives a real browser.
 *
 *   BASE_URL=http://127.0.0.1:3100 ADMIN_PASSWORD=anonlife pnpm smoke
 */
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const PASSWORD = process.env.ADMIN_PASSWORD ?? "anonlife";
const executablePath = process.env.BROWSER_PATH;

try {
  const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(3000) });
  if (!health.ok) {
    throw new Error(`HTTP ${health.status}`);
  }
} catch (err) {
  const reason = err instanceof Error ? err.message : String(err);
  console.error(
    `✗ 无法连接到 ${BASE} (${reason})\n请先在另一个终端启动服务（\`pnpm dev\` 或 \`pnpm build && pnpm start\`），或通过 BASE_URL 指定运行中的地址后再执行 \`pnpm smoke\`。`,
  );
  process.exit(1);
}

const browser = await chromium.launch(
  executablePath ? { executablePath, headless: true } : { channel: "msedge", headless: true },
);
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-CN" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const failures = [];

async function visit(path) {
  const response = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  const status = response?.status() ?? 0;
  await page.waitForTimeout(600);
  const title = await page.title();
  const actualPath = new URL(page.url()).pathname;
  if (status !== 200 || !title.includes("Anon Life") || actualPath !== path) {
    failures.push(`${path} → ${status} (${actualPath}) "${title}"`);
  }
  console.log(`${status === 200 && actualPath === path ? "✓" : "✗"} ${path} ${title}`);
}

await page.goto(`${BASE}/login`);
await page.fill('input[type="password"]', PASSWORD);
await page.click('button[type="submit"]');
await page.waitForURL((url) => url.pathname === "/", { timeout: 20000 });

for (const path of [
  "/",
  "/tasks",
  "/calendar",
  "/timeline",
  "/stats",
  `/stats/${new Date().getFullYear()}`,
  "/memos",
  "/memos/docs",
  "/goals",
  "/projects",
  "/habits",
  "/reviews",
  "/finance",
  "/assets",
  "/health",
  "/focus",
  "/archive",
  "/archive/games",
  "/archive/movies",
  "/archive/anime",
  "/archive/books",
  "/archive/search",
  "/archive/timeline",
  "/archive/stats",
  `/archive/stats/${new Date().getFullYear()}`,
  "/archive/collections",
  "/archive/import",
  "/settings",
]) {
  await visit(path);
}

const library = await (await context.request.get(`${BASE}/api/entries?pageSize=1`)).json();
if (!library.data?.[0]?.item?.id) {
  failures.push("library is empty — run `pnpm seed` for a demo library");
} else {
  const section = library.data[0].item.type === "game" ? "games" : ["book", "light_novel", "essay", "knowledge", "comic"].includes(library.data[0].item.type) ? "books" : library.data[0].item.type.startsWith("anime") ? "anime" : "movies";
  await visit(`/archive/${section}/${library.data[0].item.id}`);
}

if (errors.length) failures.push(`page errors: ${errors.slice(0, 3).join(" | ")}`);

await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} failure(s):`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");
