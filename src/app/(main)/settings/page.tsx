import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SettingsView } from "@/features/settings/settings-view";
import { listApiTokens } from "@/lib/api-tokens";
import { PROVIDERS } from "@/providers";
import { publicSettings } from "@/lib/settings";
import { MEDIA_TYPES } from "@/lib/media";
import type { ProviderId } from "@/db/schema";

export const metadata: Metadata = { title: "设置" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const db = await getDb();
  const values = await publicSettings();

  const ids = new Set<ProviderId>();
  for (const type of MEDIA_TYPES) {
    void type;
  }
  for (const id of ["tmdb", "steam", "igdb", "bangumi", "anilist", "openlibrary", "googlebooks"] as ProviderId[]) {
    ids.add(id);
  }
  const providers = await Promise.all(
    [...ids].map(async (id) => {
      const provider = PROVIDERS[id];
      return {
        id,
        label: provider?.label ?? id,
        configured: provider ? await provider.configured().catch(() => false) : false,
        requiresKey: provider?.requiresKey ?? false,
        supports: provider?.supports ?? [],
      };
    }),
  );

  const [steam] = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "steam"))
    .limit(1);
  const [bangumi] = await db
    .select()
    .from(schema.linkedAccounts)
    .where(eq(schema.linkedAccounts.provider, "bangumi"))
    .limit(1);
  const [passwordRows, tokens] = await Promise.all([
    db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, "security.admin_password_hash"))
      .limit(1),
    listApiTokens().catch(() => []),
  ]);

  const serializedTokens = tokens.map((tok) => ({
    ...tok,
    lastUsedAt: tok.lastUsedAt ? tok.lastUsedAt.toISOString() : null,
    expiresAt: tok.expiresAt ? tok.expiresAt.toISOString() : null,
    revokedAt: tok.revokedAt ? tok.revokedAt.toISOString() : null,
    createdAt: tok.createdAt.toISOString(),
  }));

  return (
    <SettingsView
      settings={values}
      providers={providers}
      steamAccount={
        steam ? { externalUserId: steam.externalUserId, displayName: steam.displayName, avatarUrl: steam.avatarUrl } : null
      }
      bangumiAccount={
        bangumi ? { externalUserId: bangumi.externalUserId, displayName: bangumi.displayName } : null
      }
      passwordChanged={Boolean(passwordRows[0])}
      apiTokens={serializedTokens}
    />
  );
}
