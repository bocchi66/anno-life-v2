import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decryptSecret, encryptSecret, maskSecret } from "./crypto";

export const SECRET_SETTING_KEYS = new Set([
  "tmdb.token",
  "steam.apiKey",
  "googlebooks.key",
  "igdb.clientId",
  "igdb.clientSecret",
]);

export const SETTING_DEFAULTS: Record<string, string | number | boolean> = {
  "app.displayName": "Anon Life",
  "app.imageDir": "public/covers",
  "app.defaultSection": "games",
  "app.theme": "dark",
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

export async function getSettings(keys?: string[]): Promise<SettingsMap> {
  const db = await getDb();
  const rows = keys?.length
    ? await db.select().from(schema.settings).where(inArray(schema.settings.key, keys))
    : await db.select().from(schema.settings);

  const stored: SettingsMap = {};
  for (const row of rows) {
    if (row.key.startsWith("security.")) continue;
    const value = decode(row.key, row.value);
    if (value !== undefined) stored[row.key] = value;
  }

  const result: SettingsMap = {};
  for (const [key, fallback] of Object.entries(SETTING_DEFAULTS)) {
    if (keys && !keys.includes(key)) continue;
    const envValue = ENV_FALLBACKS[key];
    result[key] = stored[key] ?? (envValue || fallback);
  }
  for (const [key, value] of Object.entries(stored)) {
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
  const db = await getDb();
  for (const [key, value] of Object.entries(patch)) {
    await db
      .insert(schema.settings)
      .values({ key, value: encode(key, value), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { value: encode(key, value), updatedAt: new Date() },
      });
  }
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
}
