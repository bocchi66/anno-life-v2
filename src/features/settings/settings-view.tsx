"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  CircleDot,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Unplug,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { imageSrc } from "@/lib/images";
import { SECTION_LIST } from "@/lib/media";
import { cn } from "@/lib/utils";
import { GlassThemeToggle } from "./glass-theme-toggle";
import { ApiTokensPanel, type PublicApiTokenItem } from "./api-tokens-panel";

interface ProviderRow {
  id: string;
  label: string;
  configured: boolean;
  requiresKey: boolean;
  supports: string[];
}

interface Account {
  externalUserId: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}

interface SettingsViewProps {
  settings: Record<string, string | number | boolean>;
  providers: ProviderRow[];
  steamAccount: Account | null;
  bangumiAccount: Account | null;
  passwordChanged: boolean;
  apiTokens: PublicApiTokenItem[];
}

interface FieldConfig {
  key: string;
  label: string;
  hint: string;
  secret?: boolean;
}

interface ProviderConfigMeta {
  description: string;
  fields: FieldConfig[];
}

const PROVIDER_CONFIGS: Record<string, ProviderConfigMeta> = {
  tmdb: {
    description: "影视、纪录片与动漫默认主数据源",
    fields: [
      {
        key: "tmdb.token",
        label: "TMDB Read Access Token",
        hint: "v4 Bearer Token，留空不修改",
        secret: true,
      },
    ],
  },
  steam: {
    description: "游戏元数据、库存导入与每日时长同步",
    fields: [
      {
        key: "steam.apiKey",
        label: "Steam Web API Key",
        hint: "steamcommunity.com/dev/apikey",
        secret: true,
      },
      {
        key: "steam.id",
        label: "SteamID64",
        hint: "可留空，在导入中心关联账号时自动写入",
      },
    ],
  },
  igdb: {
    description: "非 Steam 游戏元数据 · 通过 Twitch 开发者凭证鉴权",
    fields: [
      {
        key: "igdb.clientId",
        label: "Twitch Client ID",
        hint: "Twitch 开发者应用 Client ID",
        secret: true,
      },
      {
        key: "igdb.clientSecret",
        label: "Twitch Client Secret",
        hint: "与 Client ID 配套使用",
        secret: true,
      },
    ],
  },
  bangumi: {
    description: "动漫与书籍中文元数据（免 Key，需自定义 User-Agent）",
    fields: [
      {
        key: "bangumi.userAgent",
        label: "Bangumi User-Agent",
        hint: "例如 anon-life/0.2 (personal self-hosted)",
      },
    ],
  },
  googlebooks: {
    description: "书籍与漫画元数据（免 Key 可用，填 Key 提升每日配额）",
    fields: [
      {
        key: "googlebooks.key",
        label: "Google Books API Key",
        hint: "可选，用于提升每日配额",
        secret: true,
      },
    ],
  },
};

const COMPACT_PROVIDER_NOTES: Record<string, string> = {
  anilist: "旧数据外部 ID 兼容",
};

export function SettingsView({
  settings,
  providers,
  steamAccount,
  bangumiAccount,
  passwordChanged,
  apiTokens,
}: SettingsViewProps) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [cleared, setCleared] = useState<Record<string, boolean>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const provider of providers) {
      if (provider.id in PROVIDER_CONFIGS) {
        initial[provider.id] = !provider.configured && provider.requiresKey;
      }
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [unlinkingProvider, setUnlinkingProvider] = useState<string | null>(null);
  const [steamDaily, setSteamDaily] = useState(Boolean(settings["sync.steamDaily"]));
  const [metadataWeekly, setMetadataWeekly] = useState(Boolean(settings["sync.metadataWeekly"]));
  const [goal, setGoal] = useState(String(settings["reading.goal"] ?? 0));
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  function collectFieldPatch(fields: FieldConfig[]): Record<string, string> {
    const patch: Record<string, string> = {};
    for (const field of fields) {
      if (cleared[field.key]) {
        patch[field.key] = "";
        continue;
      }
      if (!(field.key in drafts)) continue;
      const trimmed = drafts[field.key].trim();
      if (field.secret) {
        if (trimmed !== "") patch[field.key] = trimmed;
      } else {
        const current = String(settings[field.key] ?? "");
        if (trimmed !== current) patch[field.key] = trimmed;
      }
    }
    return patch;
  }

  function clearFieldState(fields: FieldConfig[]) {
    const keys = new Set(fields.map((f) => f.key));
    setDrafts((prev) => {
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
    setCleared((prev) => {
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
    setRevealed((prev) => {
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  }

  async function saveProvider(provider: ProviderRow) {
    const config = PROVIDER_CONFIGS[provider.id];
    if (!config) return;
    const patch = collectFieldPatch(config.fields);
    if (!Object.keys(patch).length) return;
    setSavingProvider(provider.id);
    try {
      await apiFetch("/api/settings", { method: "PATCH", ...jsonBody(patch) });
      toast.success(`${provider.label} 配置已保存`);
      clearFieldState(config.fields);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSavingProvider(null);
    }
  }

  async function saveSettings() {
    const allFields = Object.values(PROVIDER_CONFIGS).flatMap((c) => c.fields);
    const patch: Record<string, string | number | boolean> = {
      "sync.steamDaily": steamDaily,
      "sync.metadataWeekly": metadataWeekly,
      "reading.goal": Number(goal) || 0,
      ...collectFieldPatch(allFields),
    };
    setSaving(true);
    try {
      await apiFetch("/api/settings", { method: "PATCH", ...jsonBody(patch) });
      toast.success("设置已保存");
      clearFieldState(allFields);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function copyValue(key: string, value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success("已复制");
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      toast.error("复制失败");
    }
  }

  async function unlinkAccount(provider: "steam" | "bangumi", label: string) {
    setUnlinkingProvider(provider);
    try {
      await apiFetch(`/api/accounts/${provider}`, { method: "DELETE" });
      toast.success(`已解除 ${label} 关联`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "解除关联失败");
    } finally {
      setUnlinkingProvider(null);
    }
  }

  async function changePassword() {
    setPasswordBusy(true);
    try {
      await apiFetch("/api/settings/password", {
        method: "POST",
        ...jsonBody({ currentPassword, newPassword }),
      });
      toast.success("密码已更新");
      setCurrentPassword("");
      setNewPassword("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "修改失败");
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="fade-up mx-auto max-w-4xl space-y-12">
      <header className="border-b border-line pb-6">
        <p className="eyebrow">SETTINGS</p>
        <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">设置</h1>
        <p className="mt-2 text-[15px] text-muted">API Key 仅保存在服务端，使用 AES-256-GCM 加密后存入数据库。</p>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="display text-2xl">数据源</h2>
            <p className="mt-1 text-xs text-muted">
              待配置数据源默认展开，已配置项默认收起；留空的密钥不会被修改。
            </p>
          </div>
          <Button size="sm" onClick={saveSettings} disabled={saving}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            保存设置
          </Button>
        </div>

        <div className="space-y-2.5">
          {providers
            .filter((provider) => provider.id in PROVIDER_CONFIGS)
            .map((provider) => {
              const config = PROVIDER_CONFIGS[provider.id];
              const isOpen = Boolean(expanded[provider.id]);
              const pendingPatch = collectFieldPatch(config.fields);
              const isDirty = Object.keys(pendingPatch).length > 0;
              const isSavingThis = savingProvider === provider.id;

              return (
                <div
                  key={provider.id}
                  className="overflow-hidden rounded-xl border border-line bg-surface/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))
                      }
                      aria-expanded={isOpen}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-ink">{provider.label}</span>
                          <span className="hidden truncate text-xs text-muted sm:inline">
                            {config.description}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted sm:hidden">
                          {config.description}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]",
                          provider.configured
                            ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                            : "border-amber-400/25 bg-amber-400/5 text-amber-300",
                        )}
                      >
                        <CircleDot className="size-2.5" />
                        {provider.configured ? "可用" : provider.requiresKey ? "待配置" : "可用"}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isDirty ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void saveProvider(provider)}
                          disabled={isSavingThis || saving}
                          className="h-7 px-2.5 text-xs"
                        >
                          {isSavingThis ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Check className="size-3" />
                          )}
                          保存
                        </Button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))
                        }
                        aria-label={isOpen ? `收起 ${provider.label}` : `展开 ${provider.label}`}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        <ChevronDown
                          className={cn("size-4 transition-transform duration-200", isOpen && "rotate-180")}
                        />
                      </button>
                    </div>
                  </div>

                  {isOpen ? (
                    <div
                      className={cn(
                        "grid gap-4 border-t border-line bg-surface/20 px-4 py-4",
                        config.fields.length > 1 && "sm:grid-cols-2",
                      )}
                    >
                      {config.fields.map((field) => {
                        const rawCurrent = settings[field.key];
                        const serverValue =
                          typeof rawCurrent === "string" || typeof rawCurrent === "number"
                            ? String(rawCurrent)
                            : "";
                        const serverConfigured = serverValue.length > 0;
                        const isCleared = Boolean(cleared[field.key]);
                        const hasDraft = field.key in drafts;
                        const inputValue = field.secret
                          ? (drafts[field.key] ?? "")
                          : hasDraft
                            ? drafts[field.key]
                            : isCleared
                              ? ""
                              : serverValue;
                        const isRevealed = Boolean(revealed[field.key]);
                        const copyTarget = field.secret ? (drafts[field.key] ?? "") : inputValue;
                        const canClear =
                          (hasDraft && drafts[field.key].length > 0) ||
                          (!isCleared && serverConfigured);

                        return (
                          <div key={field.key} className="space-y-1.5">
                            <Label
                              htmlFor={`setting-${field.key}`}
                              className="normal-case tracking-normal text-xs font-medium text-ink/85"
                            >
                              {field.label}
                            </Label>
                            <div className="relative">
                              <Input
                                id={`setting-${field.key}`}
                                type={field.secret && !isRevealed ? "password" : "text"}
                                value={inputValue}
                                onChange={(event) => {
                                  const nextVal = event.target.value;
                                  setCleared((prev) => ({ ...prev, [field.key]: false }));
                                  setDrafts((prev) => ({ ...prev, [field.key]: nextVal }));
                                }}
                                placeholder={
                                  isCleared
                                    ? "保存后将重置为未配置"
                                    : field.secret && serverConfigured
                                      ? serverValue
                                      : "未配置"
                                }
                                autoComplete="off"
                                className={field.secret ? "pr-24" : "pr-16"}
                              />
                              <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
                                {field.secret ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealed((prev) => ({
                                        ...prev,
                                        [field.key]: !prev[field.key],
                                      }))
                                    }
                                    title={isRevealed ? "隐藏明文" : "显示明文"}
                                    aria-label={isRevealed ? "隐藏明文" : "显示明文"}
                                    className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                                  >
                                    {isRevealed ? (
                                      <EyeOff className="size-3.5" />
                                    ) : (
                                      <Eye className="size-3.5" />
                                    )}
                                  </button>
                                ) : null}
                                {copyTarget ? (
                                  <button
                                    type="button"
                                    onClick={() => void copyValue(field.key, copyTarget)}
                                    title="复制"
                                    aria-label={`复制 ${field.label}`}
                                    className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                                  >
                                    {copiedKey === field.key ? (
                                      <Check className="size-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="size-3.5" />
                                    )}
                                  </button>
                                ) : null}
                                {isCleared ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCleared((prev) => ({ ...prev, [field.key]: false }))
                                    }
                                    title="撤销清除"
                                    aria-label={`撤销清除 ${field.label}`}
                                    className="grid size-7 place-items-center rounded-md text-amber-300 transition-colors hover:bg-surface-2"
                                  >
                                    <RotateCcw className="size-3.5" />
                                  </button>
                                ) : canClear ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (hasDraft && drafts[field.key].length > 0) {
                                        setDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[field.key];
                                          return next;
                                        });
                                      } else if (serverConfigured) {
                                        setDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[field.key];
                                          return next;
                                        });
                                        setCleared((prev) => ({ ...prev, [field.key]: true }));
                                      }
                                    }}
                                    title="清除配置"
                                    aria-label={`清除 ${field.label}`}
                                    className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-rose-300"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                            <p
                              className={cn(
                                "text-xs",
                                isCleared ? "text-amber-300/90" : "text-muted/80",
                              )}
                            >
                              {isCleared ? "已标记清空，点击保存后生效" : field.hint}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {providers
            .filter((provider) => !(provider.id in PROVIDER_CONFIGS))
            .map((provider) => (
              <div
                key={provider.id}
                className="flex items-center justify-between rounded-xl border border-line bg-surface/30 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[13px] text-ink">{provider.label}</p>
                  <p className="truncate text-xs text-muted">
                    {COMPACT_PROVIDER_NOTES[provider.id] ?? (provider.supports.join(" · ") || "免配置元数据")}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-300">
                  <CircleDot className="size-2.5" />
                  可用
                </span>
              </div>
            ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="display text-2xl">已关联账号</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <AccountCard
            label="Steam"
            account={steamAccount}
            emptyHint="在导入中心填写 SteamID 关联"
            href="/archive/import"
            unlinking={unlinkingProvider === "steam"}
            onUnlink={() => void unlinkAccount("steam", "Steam")}
          />
          <AccountCard
            label="Bangumi"
            account={bangumiAccount}
            emptyHint="在导入中心填写用户名导入"
            href="/archive/import"
            unlinking={unlinkingProvider === "bangumi"}
            onUnlink={() => void unlinkAccount("bangumi", "Bangumi")}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="display text-2xl">同步与目标</h2>
        <div className="divide-y divide-line rounded-xl border border-line bg-surface/40 px-4">
          <Row label="每日同步 Steam 时长" hint="每日一次，只更新累计时长与成就，不生成日志">
            <Switch checked={steamDaily} onCheckedChange={setSteamDaily} />
          </Row>
          <Row label="每周刷新连载元数据" hint="针对连载中的剧集与新番">
            <Switch checked={metadataWeekly} onCheckedChange={setMetadataWeekly} />
          </Row>
          <Row label="年度阅读目标" hint="用于统计页的阅读进度环">
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                className="h-8 w-20 text-right"
              />
              <span className="text-xs text-muted">本</span>
            </div>
          </Row>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="display text-2xl">外观</h2>
        <GlassThemeToggle />
      </section>

      <section className="space-y-4">
        <h2 className="display flex items-center gap-2 text-2xl">
          <ShieldCheck className="size-5" /> 安全
        </h2>
        <div className="rounded-xl border border-line bg-surface/40 p-5">
          <p className="text-xs text-muted">
            {passwordChanged
              ? "管理员密码已在本应用中修改过。"
              : "当前使用环境变量或默认密码，建议在此修改。"}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>当前密码</Label>
              <Input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
              />
            </div>
            <div className="space-y-1.5">
              <Label>新密码（至少 6 位）</Label>
              <Input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={changePassword}
              disabled={passwordBusy || !currentPassword || newPassword.length < 6}
            >
              <KeyRound className="size-3.5" />
              {passwordBusy ? "更新中…" : "更新密码"}
            </Button>
          </div>
        </div>
      </section>

      <ApiTokensPanel initialTokens={apiTokens} />

      <section className="space-y-4">
        <h2 className="display text-2xl">数据</h2>
        <div className="rounded-xl border border-line bg-surface/40 p-5">
          <p className="text-xs leading-relaxed text-muted">
            所有数据都保存在你自己的 PostgreSQL / PGlite 中。JSON 导出包含全部表（不含密钥），可用于完整备份；
            CSV 导出适合导入表格或做二次分析。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ExportMenuButton format="json" label="导出 JSON" />
            <ExportMenuButton format="csv" label="导出 CSV" />
          </div>
        </div>
      </section>

      <p className="border-t border-line pt-6 text-center text-xs text-muted/70">
        Anon Life · 个人生活工作台 · 单用户自托管
      </p>
    </div>
  );
}

function ExportMenuButton({ format, label }: { format: "json" | "csv"; label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Download className="size-3.5" />
          {label}
          <ChevronDown className="size-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuItem asChild>
          <a href={`/api/export?format=${format}`} download>
            导出全部数据
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {SECTION_LIST.map((section) => (
          <DropdownMenuItem key={section.key} asChild>
            <a href={`/api/export?format=${format}&section=${section.key}`} download>
              {section.key === "books" ? "仅导出书籍库（含漫画）" : `仅导出${section.label}库`}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div>
        <p className="text-sm">{label}</p>
        <p className="mt-0.5 text-xs text-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function AccountCard({
  label,
  account,
  emptyHint,
  href,
  unlinking,
  onUnlink,
}: {
  label: string;
  account: Account | null;
  emptyHint: string;
  href: string;
  unlinking: boolean;
  onUnlink: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="rounded-xl border border-line bg-surface/40 p-4">
      <div className="flex items-center justify-between">
        <span className="text-[13px]">{label}</span>
        <Badge variant={account ? "section" : "outline"}>{account ? "已关联" : "未关联"}</Badge>
      </div>
      {account ? (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-2.5">
            {account.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageSrc(account.avatarUrl)} alt="" className="size-8 rounded-full border border-line" />
            ) : (
              <span className="grid size-8 place-items-center rounded-full border border-line">
                <UserRound className="size-3.5 text-muted" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{account.displayName ?? account.externalUserId}</p>
              <p className="truncate font-mono text-xs text-muted">{account.externalUserId}</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2.5">
            <span className="text-xs text-muted/80">仅解除账号绑定，不会删除已导入记录</span>
            {confirming ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unlinking}
                  onClick={() => setConfirming(false)}
                  className="h-7 px-2 text-[11px]"
                >
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unlinking}
                  onClick={() => {
                    setConfirming(false);
                    onUnlink();
                  }}
                  className="h-7 border-rose-400/40 px-2 text-[11px] text-rose-300 hover:bg-rose-400/10"
                >
                  {unlinking ? <Loader2 className="size-3 animate-spin" /> : null}
                  确认解除
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={unlinking}
                onClick={() => setConfirming(true)}
                className="h-7 shrink-0 px-2.5 text-[11px] text-muted hover:text-rose-300"
              >
                {unlinking ? <Loader2 className="size-3 animate-spin" /> : <Unplug className="size-3" />}
                解除关联
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Unplug className="size-3" /> {emptyHint}
          </span>
          <Link href={href} className="underline underline-offset-2 hover:text-ink">
            前往
          </Link>
        </div>
      )}
    </div>
  );
}
