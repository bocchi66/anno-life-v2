import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateBilibiliVideoCache } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { publicSettings, SECRET_SETTING_KEYS, SETTING_DEFAULTS, setSettings } from "@/lib/settings";
import { normalizeBilibiliCookie } from "@/lib/tikhub";
import {
  parseHiddenModules,
  resolveDefaultHomePath,
  resolveDisplayName,
  serializeHiddenModules,
} from "@/lib/workbench-prefs";
import { PROVIDERS, providerStatuses } from "@/providers";
import type { ProviderId } from "@/db/schema";
import { MEDIA_TYPES } from "@/lib/media";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const db = await getDb();
    const values = await publicSettings();

    const ids = new Set<ProviderId>();
    for (const type of MEDIA_TYPES) {
      const statuses = await providerStatuses(type);
      for (const s of statuses) ids.add(s.provider);
    }
    const providers = await Promise.all(
      [...ids].map(async (id) => {
        const provider = PROVIDERS[id];
        return {
          id,
          label: provider?.label ?? id,
          supports: provider?.supports ?? [],
          requiresKey: provider?.requiresKey ?? false,
          configured: provider ? await provider.configured().catch(() => false) : false,
        };
      }),
    );

    const [steamAccount] = await db
      .select()
      .from(schema.linkedAccounts)
      .where(eq(schema.linkedAccounts.provider, "steam"))
      .limit(1);
    const [bangumiAccount] = await db
      .select()
      .from(schema.linkedAccounts)
      .where(eq(schema.linkedAccounts.provider, "bangumi"))
      .limit(1);
    const recentRuns = await db
      .select()
      .from(schema.syncRuns)
      .orderBy(desc(schema.syncRuns.createdAt))
      .limit(5);
    const passwordRows = await db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, "security.admin_password_hash"))
      .limit(1);

    return ok({
      settings: values,
      providers,
      steamAccount: steamAccount ?? null,
      bangumiAccount: bangumiAccount ?? null,
      recentRuns,
      passwordChanged: Boolean(passwordRows[0]),
      secretKeys: [...SECRET_SETTING_KEYS],
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<Record<string, unknown>>(request);
    if (!body || typeof body !== "object") return fail("VALIDATION_ERROR", "参数不合法", 422);

    const patch: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(body)) {
      if (!(key in SETTING_DEFAULTS)) continue;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") continue;
      if (typeof value === "string" && value.includes("•")) continue;
      if (key === "app.displayName") {
        patch[key] = resolveDisplayName(value);
      } else if (key === "workbench.defaultHome") {
        patch[key] = resolveDefaultHomePath(value);
      } else if (key === "workbench.hiddenModules") {
        patch[key] = serializeHiddenModules(parseHiddenModules(value));
      } else if (key === "workbench.sidebarArchiveOpen") {
        patch[key] = Boolean(value);
      } else if (key === "tikhub.bilibiliCookie" && typeof value === "string") {
        patch[key] = value.trim() ? normalizeBilibiliCookie(value) : "";
      } else {
        patch[key] = value;
      }
    }
    if (!Object.keys(patch).length) return fail("VALIDATION_ERROR", "没有可更新的设置项", 422);

    await setSettings(patch);
    if ("tikhub.bilibiliCookie" in patch) {
      await invalidateBilibiliVideoCache();
    }
    return ok({ updated: Object.keys(patch) });
  } catch (error) {
    return handleRouteError(error);
  }
}
