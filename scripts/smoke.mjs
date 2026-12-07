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
  if (status !== 200 || !title.includes("Anon Life")) {
    failures.push(`${path} → ${status} "${title}"`);
  }
  console.log(`${status === 200 ? "✓" : "✗"} ${path} ${title}`);
}

await page.goto(`${BASE}/login`);
await page.fill('input[type="password"]', PASSWORD);
await page.click('button[type="submit"]');
await page.waitForURL((url) => url.pathname === "/", { timeout: 20000 });

for (const path of [
  "/",
  "/games",
  "/movies",
  "/anime",
  "/books",
  "/search",
  "/timeline",
  "/stats",
  `/stats/${new Date().getFullYear()}`,
  "/collections",
  "/import",
  "/settings",
]) {
  await visit(path);
}

const library = await (await context.request.get(`${BASE}/api/entries?pageSize=1`)).json();
if (!library.data?.[0]?.item?.id) {
  failures.push("library is empty — run `pnpm seed` for a demo library");
} else {
  const section = library.data[0].item.type === "game" ? "games" : library.data[0].item.type === "book" ? "books" : library.data[0].item.type.startsWith("anime") ? "anime" : "movies";
  await visit(`/${section}/${library.data[0].item.id}`);
}

if (errors.length) failures.push(`page errors: ${errors.slice(0, 3).join(" | ")}`);

await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} failure(s):`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");
