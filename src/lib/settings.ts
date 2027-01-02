import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { decryptSecret, encryptSecret, maskSecret } from "./crypto";
import {
  normalizeDocCategoryList,
  parseDocCategories,
} from "./doc-categories";
import {
  normalizeAssetConfig,
  parseAssetConfig,
  serializeAssetConfig,
  type AssetConfig,
} from "./asset-config";
import {
  normalizeFocusCoinConfig,
  parseFocusCoinConfig,
  serializeFocusCoinConfig,
  type FocusCoinConfig,
} from "./focus-config";
import {
  normalizeFocusImmersivePrefs,
  parseFocusImmersivePrefs,
  serializeFocusImmersivePrefs,
  type FocusImmersivePrefs,
} from "./focus-immersive";
import {
  normalizeLifeCalendarPrefs,
  parseLifeCalendarPrefs,
  serializeLifeCalendarPrefs,
  type LifeCalendarPrefs,
} from "./life-calendar-prefs";
import {
  normalizeFinanceConfig,
  parseFinanceConfig,
  serializeFinanceConfig,
  type FinanceConfig,
} from "./finance-config";
import { getPerfBucket, invalidateSettingsCache } from "./perf-cache";
import {
  normalizeTaskCalendarPrefs,
  parseTaskCalendarPrefs,
  serializeTaskCalendarPrefs,
  type TaskCalendarPrefs,
} from "./task-calendar-prefs";
import {
  normalizeTaskCategoryList,
  parseTaskCategories,
  type TaskCategoryOption,
} from "./task-categories";
import {
  parseHiddenModules,
  resolveDefaultHomePath,
  resolveDisplayName,
  type WorkbenchPreferences,
} from "./workbench-prefs";

const withRequestCache = <T extends (...args: never[]) => unknown>(fn: T): T =>
  typeof cache === "function" ? cache(fn) : fn;

export const SECRET_SETTING_KEYS = new Set([
  "tmdb.token",
  "steam.apiKey",
  "googlebooks.key",
  "igdb.clientId",
  "igdb.clientSecret",
  "tikhub.apiKey",
  "tikhub.bilibiliCookie",
]);

export const SETTING_DEFAULTS: Record<string, string | number | boolean> = {
  "app.displayName": "Anon Life",
  "app.imageDir": "public/covers",
  "app.defaultSection": "games",
  "app.theme": "dark",
  "workbench.defaultHome": "/",
  "workbench.sidebarArchiveOpen": false,
  "workbench.hiddenModules": "",
  "tasks.categories": "",
  "tasks.calendarPrefs": "",
  "lifeCalendar.prefs": "",
  "docs.categories": "",
  "finance.config": "",
  "assets.config": "",
  "focus.config": "",
  "focus.immersivePrefs": "",
  "reading.goal": 0,
  "sync.steamDaily": true,
  "sync.metadataWeekly": true,
  "tmdb.token": "",
  "steam.apiKey": "",
  "steam.id": "",
  "steam.vanity": "",
  "googlebooks.key": "",
  "igdb.clientId": "",
  "igdb.clientSecret": "",
  "bangumi.userAgent": "anon-life/0.2 (personal self-hosted)",
  "tikhub.apiKey": "",
  "tikhub.bilibiliCookie": "",
};

export const ENV_FALLBACKS: Record<string, string | undefined> = {
  "tmdb.token": process.env.TMDB_READ_ACCESS_TOKEN,
  "steam.apiKey": process.env.STEAM_API_KEY,
  "steam.id": process.env.STEAM_ID,
  "googlebooks.key": process.env.GOOGLE_BOOKS_API_KEY,
  "igdb.clientId": process.env.TWITCH_CLIENT_ID,
  "igdb.clientSecret": process.env.TWITCH_CLIENT_SECRET,
  "bangumi.userAgent": process.env.BANGUMI_USER_AGENT,
  "app.imageDir": process.env.IMAGE_STORAGE_DIR,
  "tikhub.apiKey": process.env.TIKHUB_API_KEY,
  "tikhub.bilibiliCookie": process.env.BILIBILI_COOKIE,
};

export type SettingsMap = Record<string, string | number | boolean>;

interface RawValue {
  v?: string | number | boolean;
  enc?: string;
}

function decode(key: string, raw: unknown): string | number | boolean | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as RawValue;
  if (typeof value.enc === "string") return decryptSecret(value.enc);
  return value.v;
}

function encode(key: string, value: string | number | boolean): RawValue {
  if (SECRET_SETTING_KEYS.has(key) && typeof value === "string" && value.length > 0) {
    return { enc: encryptSecret(value) };
  }
  return { v: value };
}

async function loadStoredSettingsMap(): Promise<Map<string, string | number | boolean>> {
  const db = await getDb();
  const bucket = getPerfBucket(db, true);
  if (bucket.allSettings) {
    return bucket.allSettings as Map<string, string | number | boolean>;
  }

  const genBefore = bucket.settingsGen;
  const rows = await db.select().from(schema.settings);
  const stored = new Map<string, string | number | boolean>();
  for (const row of rows) {
    if (row.key.startsWith("security.")) continue;
    const value = decode(row.key, row.value);
    if (value !== undefined) stored.set(row.key, value);
  }
  if (bucket.settingsGen === genBefore) {
    bucket.allSettings = stored;
  }
  return stored;
}

export async function getSettings(keys?: string[]): Promise<SettingsMap> {
  const storedMap = await loadStoredSettingsMap();

  const result: SettingsMap = {};
  for (const [key, fallback] of Object.entries(SETTING_DEFAULTS)) {
    if (keys && !keys.includes(key)) continue;
    const envValue = ENV_FALLBACKS[key];
    result[key] = storedMap.get(key) ?? (envValue || fallback);
  }
  for (const [key, value] of storedMap.entries()) {
    if (keys && !keys.includes(key)) continue;
    if (!(key in result)) result[key] = value;
  }
  return result;
}

export async function getSetting<T extends string | number | boolean>(
  key: string,
  fallback: T,
): Promise<T> {
  const values = await getSettings([key]);
  return (values[key] as T) ?? fallback;
}

export async function setSettings(patch: SettingsMap): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  const db = await getDb();
  const now = new Date();
  await Promise.all(
    entries.map(([key, value]) =>
      db
        .insert(schema.settings)
        .values({ key, value: encode(key, value), updatedAt: now })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: encode(key, value), updatedAt: now },
        }),
    ),
  );
  invalidateSettingsCache(db);
}

/** Never expose secrets to the client: only masked previews + configured flags. */
export async function publicSettings() {
  const values = await getSettings();
  const masked: SettingsMap = {};
  for (const [key, value] of Object.entries(values)) {
    masked[key] = SECRET_SETTING_KEYS.has(key) ? maskSecret(String(value ?? "")) : value;
  }
  return masked;
}

export interface ProviderCredentials {
  tmdbToken: string;
  steamApiKey: string;
  steamId: string;
  googleBooksKey: string;
  igdbClientId: string;
  igdbClientSecret: string;
  bangumiUserAgent: string;
}

export async function getProviderCredentials(): Promise<ProviderCredentials> {
  const values = await getSettings([
    "tmdb.token",
    "steam.apiKey",
    "steam.id",
    "googlebooks.key",
    "igdb.clientId",
    "igdb.clientSecret",
    "bangumi.userAgent",
  ]);
  return {
    tmdbToken: String(values["tmdb.token"] ?? ""),
    steamApiKey: String(values["steam.apiKey"] ?? ""),
    steamId: String(values["steam.id"] ?? ""),
    googleBooksKey: String(values["googlebooks.key"] ?? ""),
    igdbClientId: String(values["igdb.clientId"] ?? ""),
    igdbClientSecret: String(values["igdb.clientSecret"] ?? ""),
    bangumiUserAgent: String(values["bangumi.userAgent"] ?? "anon-life/0.2 (personal self-hosted)"),
  };
}

export async function deleteSetting(key: string): Promise<void> {
  const db = await getDb();
  await db.delete(schema.settings).where(eq(schema.settings.key, key));
  invalidateSettingsCache(db);
}

export const getWorkbenchPreferences = withRequestCache(async (): Promise<WorkbenchPreferences> => {
  const values = await getSettings([
    "app.displayName",
    "workbench.defaultHome",
    "workbench.sidebarArchiveOpen",
    "workbench.hiddenModules",
  ]);
  return {
    displayName: resolveDisplayName(values["app.displayName"]),
    defaultHome: resolveDefaultHomePath(values["workbench.defaultHome"]),
    sidebarArchiveOpen: Boolean(values["workbench.sidebarArchiveOpen"]),
    hiddenModules: parseHiddenModules(values["workbench.hiddenModules"]),
  };
});

export async function getTaskCategories(): Promise<TaskCategoryOption[]> {
  const raw = await getSetting("tasks.categories", "");
  return parseTaskCategories(raw);
}

export async function saveTaskCategories(list: TaskCategoryOption[]): Promise<TaskCategoryOption[]> {
  const normalized = normalizeTaskCategoryList(list);
  await setSettings({ "tasks.categories": JSON.stringify(normalized) });
  return normalized;
}

export async function getDocCategories(dbOverride?: DB): Promise<string[]> {
  if (!dbOverride) {
    const raw = await getSetting("docs.categories", "");
    return parseDocCategories(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "docs.categories"))
    .limit(1);
  const decoded = row ? decode("docs.categories", row.value) : "";
  return parseDocCategories(decoded);
}

export async function saveDocCategories(list: string[], dbOverride?: DB): Promise<string[]> {
  const normalized = normalizeDocCategoryList(list);
  const serialized = JSON.stringify(normalized);
  if (!dbOverride) {
    await setSettings({ "docs.categories": serialized });
    return normalized;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({ key: "docs.categories", value: encode("docs.categories", serialized), updatedAt: now })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("docs.categories", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return normalized;
}

export async function getTaskCalendarPrefs(dbOverride?: DB): Promise<TaskCalendarPrefs> {
  if (!dbOverride) {
    const raw = await getSetting("tasks.calendarPrefs", "");
    return parseTaskCalendarPrefs(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "tasks.calendarPrefs"))
    .limit(1);
  const decoded = row ? decode("tasks.calendarPrefs", row.value) : "";
  return parseTaskCalendarPrefs(decoded);
}

export async function saveTaskCalendarPrefs(
  patch: Partial<TaskCalendarPrefs>,
  dbOverride?: DB,
): Promise<TaskCalendarPrefs> {
  const current = await getTaskCalendarPrefs(dbOverride);
  const next = normalizeTaskCalendarPrefs({ ...current, ...patch });
  const serialized = serializeTaskCalendarPrefs(next);
  if (!dbOverride) {
    await setSettings({ "tasks.calendarPrefs": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "tasks.calendarPrefs",
      value: encode("tasks.calendarPrefs", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("tasks.calendarPrefs", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}

export async function getFinanceConfig(dbOverride?: DB): Promise<FinanceConfig> {
  if (!dbOverride) {
    const raw = await getSetting("finance.config", "");
    return parseFinanceConfig(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "finance.config"))
    .limit(1);
  const decoded = row ? decode("finance.config", row.value) : "";
  return parseFinanceConfig(decoded);
}

export async function saveFinanceConfig(
  config: FinanceConfig,
  dbOverride?: DB,
): Promise<FinanceConfig> {
  const next = normalizeFinanceConfig(config);
  const serialized = serializeFinanceConfig(next);
  if (!dbOverride) {
    await setSettings({ "finance.config": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "finance.config",
      value: encode("finance.config", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("finance.config", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}

export async function getAssetConfig(dbOverride?: DB): Promise<AssetConfig> {
  if (!dbOverride) {
    const raw = await getSetting("assets.config", "");
    return parseAssetConfig(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "assets.config"))
    .limit(1);
  const decoded = row ? decode("assets.config", row.value) : "";
  return parseAssetConfig(decoded);
}

export async function saveAssetConfig(
  config: AssetConfig,
  dbOverride?: DB,
): Promise<AssetConfig> {
  const next = normalizeAssetConfig(config);
  const serialized = serializeAssetConfig(next);
  if (!dbOverride) {
    await setSettings({ "assets.config": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "assets.config",
      value: encode("assets.config", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("assets.config", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}

export async function getFocusCoinConfig(dbOverride?: DB): Promise<FocusCoinConfig> {
  if (!dbOverride) {
    const raw = await getSetting("focus.config", "");
    return parseFocusCoinConfig(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "focus.config"))
    .limit(1);
  const decoded = row ? decode("focus.config", row.value) : "";
  return parseFocusCoinConfig(decoded);
}

export async function saveFocusCoinConfig(
  patch: Partial<FocusCoinConfig>,
  dbOverride?: DB,
): Promise<FocusCoinConfig> {
  const current = await getFocusCoinConfig(dbOverride);
  const next = normalizeFocusCoinConfig({ ...current, ...patch });
  const serialized = serializeFocusCoinConfig(next);
  if (!dbOverride) {
    await setSettings({ "focus.config": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "focus.config",
      value: encode("focus.config", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("focus.config", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}

export async function getLifeCalendarPrefs(dbOverride?: DB): Promise<LifeCalendarPrefs> {
  if (!dbOverride) {
    const raw = await getSetting("lifeCalendar.prefs", "");
    return parseLifeCalendarPrefs(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "lifeCalendar.prefs"))
    .limit(1);
  const decoded = row ? decode("lifeCalendar.prefs", row.value) : "";
  return parseLifeCalendarPrefs(decoded);
}

export async function saveLifeCalendarPrefs(
  patch: Partial<LifeCalendarPrefs>,
  dbOverride?: DB,
): Promise<LifeCalendarPrefs> {
  const current = await getLifeCalendarPrefs(dbOverride);
  const next = normalizeLifeCalendarPrefs({ ...current, ...patch });
  const serialized = serializeLifeCalendarPrefs(next);
  if (!dbOverride) {
    await setSettings({ "lifeCalendar.prefs": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "lifeCalendar.prefs",
      value: encode("lifeCalendar.prefs", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("lifeCalendar.prefs", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}

export async function getTikHubApiKey(dbOverride?: DB): Promise<string> {
  if (!dbOverride) {
    const raw = await getSetting("tikhub.apiKey", "");
    return String(raw ?? "").trim();
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "tikhub.apiKey"))
    .limit(1);
  const decoded = row ? decode("tikhub.apiKey", row.value) : undefined;
  const resolved = decoded ?? ENV_FALLBACKS["tikhub.apiKey"] ?? "";
  return String(resolved).trim();
}

export async function getBilibiliCookie(dbOverride?: DB): Promise<string> {
  if (!dbOverride) {
    const raw = await getSetting("tikhub.bilibiliCookie", "");
    return String(raw ?? "").trim();
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "tikhub.bilibiliCookie"))
    .limit(1);
  const decoded = row ? decode("tikhub.bilibiliCookie", row.value) : undefined;
  const resolved = decoded ?? ENV_FALLBACKS["tikhub.bilibiliCookie"] ?? "";
  return String(resolved).trim();
}

export async function getFocusImmersivePrefs(dbOverride?: DB): Promise<FocusImmersivePrefs> {
  if (!dbOverride) {
    const raw = await getSetting("focus.immersivePrefs", "");
    return parseFocusImmersivePrefs(raw);
  }
  const [row] = await dbOverride
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "focus.immersivePrefs"))
    .limit(1);
  const decoded = row ? decode("focus.immersivePrefs", row.value) : "";
  return parseFocusImmersivePrefs(decoded);
}

export async function saveFocusImmersivePrefs(
  patch: Partial<FocusImmersivePrefs>,
  dbOverride?: DB,
): Promise<FocusImmersivePrefs> {
  const current = await getFocusImmersivePrefs(dbOverride);
  const next = normalizeFocusImmersivePrefs({ ...current, ...patch });
  const serialized = serializeFocusImmersivePrefs(next);
  if (!dbOverride) {
    await setSettings({ "focus.immersivePrefs": serialized });
    return next;
  }
  const now = new Date();
  await dbOverride
    .insert(schema.settings)
    .values({
      key: "focus.immersivePrefs",
      value: encode("focus.immersivePrefs", serialized),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: encode("focus.immersivePrefs", serialized), updatedAt: now },
    });
  invalidateSettingsCache(dbOverride);
  return next;
}
