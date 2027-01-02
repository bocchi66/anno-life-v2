"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Check,
  ChevronDown,
  CircleDot,
  Compass,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  LayoutGrid,
  Loader2,
  Palette,
  PlugZap,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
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
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { imageSrc } from "@/lib/images";
import { SECTION_LIST } from "@/lib/media";
import { cn } from "@/lib/utils";
import {
  DEFAULT_HOME_OPTIONS,
  WORKBENCH_MODULES,
  WORKBENCH_MODULE_GROUPS,
  parseHiddenModules,
  resolveDefaultHomePath,
  resolveDisplayName,
  serializeHiddenModules,
  type WorkbenchModuleId,
} from "@/lib/workbench-prefs";
import type { PublicApiTokenItem } from "./api-tokens-panel";

const GlassThemeToggle = dynamic(
  () => import("./glass-theme-toggle").then((m) => m.GlassThemeToggle),
  { ssr: false, loading: () => <div className="surface-card h-[220px] animate-pulse" /> },
);

const ApiTokensPanel = dynamic(
  () => import("./api-tokens-panel").then((m) => m.ApiTokensPanel),
  { ssr: false, loading: () => <div className="surface-card h-48 animate-pulse" /> },
);

export type SettingsTab = "general" | "archive" | "security" | "data";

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
  initialTab?: SettingsTab;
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

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "general", label: "通用与外观", icon: SlidersHorizontal },
  { id: "archive", label: "兴趣档案", icon: Compass },
  { id: "security", label: "安全与 API", icon: ShieldCheck },
  { id: "data", label: "数据备份", icon: DatabaseBackup },
];

export function SettingsView({
  settings,
  providers,
  steamAccount,
  bangumiAccount,
  passwordChanged,
  apiTokens,
  initialTab = "general",
}: SettingsViewProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // General & Workbench Preferences
  const [displayName, setDisplayName] = useState(() =>
    resolveDisplayName(settings["app.displayName"]),
  );
  const [defaultHome, setDefaultHome] = useState(() =>
    resolveDefaultHomePath(settings["workbench.defaultHome"]),
  );
  const [sidebarArchiveOpen, setSidebarArchiveOpen] = useState(
    Boolean(settings["workbench.sidebarArchiveOpen"]),
  );
  const [hiddenModules, setHiddenModules] = useState<WorkbenchModuleId[]>(() =>
    parseHiddenModules(settings["workbench.hiddenModules"]),
  );
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Archive Provider & Sync Settings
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
  const [savingArchive, setSavingArchive] = useState(false);
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [unlinkingProvider, setUnlinkingProvider] = useState<string | null>(null);
  const [steamDaily, setSteamDaily] = useState(Boolean(settings["sync.steamDaily"]));
  const [metadataWeekly, setMetadataWeekly] = useState(Boolean(settings["sync.metadataWeekly"]));
  const [goal, setGoal] = useState(String(settings["reading.goal"] ?? 0));

  // Security
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  // TikHub API Key
  const [tikhubDraft, setTikhubDraft] = useState("");
  const [tikhubCleared, setTikhubCleared] = useState(false);
  const [tikhubRevealed, setTikhubRevealed] = useState(false);
  const [tikhubSaving, setTikhubSaving] = useState(false);
  const [tikhubTesting, setTikhubTesting] = useState(false);
  const [tikhubTestInfo, setTikhubTestInfo] = useState<{
    apiKeyName: string | null;
    email: string | null;
    balance: number | null;
  } | null>(null);
  const tikhubMaskedValue = String(settings["tikhub.apiKey"] ?? "");
  const tikhubConfigured = tikhubMaskedValue.length > 0;
  const [biliCookieDraft, setBiliCookieDraft] = useState("");
  const [biliCookieCleared, setBiliCookieCleared] = useState(false);
  const [biliCookieRevealed, setBiliCookieRevealed] = useState(false);
  const [biliCookieSaving, setBiliCookieSaving] = useState(false);
  const [biliCookieTesting, setBiliCookieTesting] = useState(false);
  const [biliCookieInfo, setBiliCookieInfo] = useState<{
    uname: string | null;
    isVip: boolean;
    vipLabel: string | null;
  } | null>(null);
  const [biliGuideOpen, setBiliGuideOpen] = useState(false);
  const biliCookieMaskedValue = String(settings["tikhub.bilibiliCookie"] ?? "");
  const biliCookieConfigured = biliCookieMaskedValue.length > 0;

  const hiddenSet = new Set(hiddenModules);
  const enabledModuleCount = WORKBENCH_MODULES.length - hiddenSet.size;

  function switchTab(next: string) {
    const tab = (next as SettingsTab) || "general";
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const nextUrl = tab === "general" ? "/settings" : `/settings?tab=${tab}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }

  function toggleModuleVisibility(id: WorkbenchModuleId, visible: boolean) {
    setHiddenModules((prev) => {
      const next = new Set(prev);
      if (visible) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return parseHiddenModules([...next]);
    });
  }

  async function saveGeneralSettings() {
    setSavingGeneral(true);
    try {
      const normalizedName = resolveDisplayName(displayName);
      const normalizedHome = resolveDefaultHomePath(defaultHome);
      await apiFetch("/api/settings", {
        method: "PATCH",
        ...jsonBody({
          "app.displayName": normalizedName,
          "workbench.defaultHome": normalizedHome,
          "workbench.sidebarArchiveOpen": sidebarArchiveOpen,
          "workbench.hiddenModules": serializeHiddenModules(hiddenModules),
        }),
      });
      setDisplayName(normalizedName);
      setDefaultHome(normalizedHome);
      toast.success("工作台偏好已保存");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSavingGeneral(false);
    }
  }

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

  async function saveArchiveSettings() {
    const allFields = Object.values(PROVIDER_CONFIGS).flatMap((c) => c.fields);
    const patch: Record<string, string | number | boolean> = {
      "sync.steamDaily": steamDaily,
      "sync.metadataWeekly": metadataWeekly,
      "reading.goal": Number(goal) || 0,
      ...collectFieldPatch(allFields),
    };
    setSavingArchive(true);
    try {
      await apiFetch("/api/settings", { method: "PATCH", ...jsonBody(patch) });
      toast.success("兴趣档案设置已保存");
      clearFieldState(allFields);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSavingArchive(false);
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
      toast.success("密码已更新，其余终端旧会话已吊销");
      setCurrentPassword("");
      setNewPassword("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "修改失败");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function saveTikHubKey() {
    const trimmed = tikhubDraft.trim();
    if (!tikhubCleared && !trimmed) {
      toast.error("请输入新的 TikHub API Key，或点击清除后保存");
      return;
    }
    setTikhubSaving(true);
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        ...jsonBody({ "tikhub.apiKey": tikhubCleared ? "" : trimmed }),
      });
      toast.success(tikhubCleared ? "TikHub API Key 已清空" : "TikHub API Key 已加密保存");
      setTikhubDraft("");
      setTikhubCleared(false);
      setTikhubRevealed(false);
      setTikhubTestInfo(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存 TikHub API Key 失败");
    } finally {
      setTikhubSaving(false);
    }
  }

  async function testTikHubKey() {
    const candidate = tikhubCleared ? "" : tikhubDraft.trim();
    if (!candidate && !tikhubConfigured) {
      toast.error("请先输入或保存 TikHub API Key");
      return;
    }
    setTikhubTesting(true);
    try {
      const info = await apiFetch<{
        ok: true;
        apiKeyName: string | null;
        email: string | null;
        balance: number | null;
        isActive: boolean;
      }>("/api/settings/tikhub/test", {
        method: "POST",
        ...jsonBody(candidate ? { apiKey: candidate } : {}),
      });
      setTikhubTestInfo({
        apiKeyName: info.apiKeyName,
        email: info.email,
        balance: info.balance,
      });
      toast.success(
        `TikHub 连接成功${info.apiKeyName ? `（${info.apiKeyName}）` : ""}${
          typeof info.balance === "number" ? ` · 余额 $${info.balance.toFixed(3)}` : ""
        }`,
      );
    } catch (error) {
      setTikhubTestInfo(null);
      toast.error(error instanceof Error ? error.message : "TikHub 连接测试失败");
    } finally {
      setTikhubTesting(false);
    }
  }

  async function saveBiliCookie() {
    const trimmed = biliCookieDraft.trim();
    if (!biliCookieCleared && !trimmed) {
      toast.error("请输入 B 站 Cookie，或点击清除后保存");
      return;
    }
    setBiliCookieSaving(true);
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        ...jsonBody({ "tikhub.bilibiliCookie": biliCookieCleared ? "" : trimmed }),
      });
      toast.success(
        biliCookieCleared
          ? "B 站 Cookie 已清空，旧 B 站缓存已清除"
          : "B 站 Cookie 已加密保存，旧 B 站视频缓存已自动失效刷新",
      );
      setBiliCookieDraft("");
      setBiliCookieCleared(false);
      setBiliCookieRevealed(false);
      setBiliCookieInfo(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存 B 站 Cookie 失败");
    } finally {
      setBiliCookieSaving(false);
    }
  }

  async function testBiliCookie() {
    const candidate = biliCookieCleared ? "" : biliCookieDraft.trim();
    if (!candidate && !biliCookieConfigured) {
      toast.error("请先输入或保存 B 站 Cookie");
      return;
    }
    setBiliCookieTesting(true);
    try {
      const info = await apiFetch<{
        ok: true;
        uname: string | null;
        isVip: boolean;
        vipLabel: string | null;
      }>("/api/settings/bilibili/test", {
        method: "POST",
        ...jsonBody(candidate ? { cookie: candidate } : {}),
      });
      setBiliCookieInfo({
        uname: info.uname,
        isVip: info.isVip,
        vipLabel: info.vipLabel,
      });
      toast.success(
        `B 站 Cookie 有效${info.uname ? `（${info.uname}）` : ""} · ${
          info.isVip ? `大会员可解锁 1080P+/4K` : "已登录可解锁 720P/1080P"
        }`,
      );
    } catch (error) {
      setBiliCookieInfo(null);
      toast.error(error instanceof Error ? error.message : "验证 B 站 Cookie 失败");
    } finally {
      setBiliCookieTesting(false);
    }
  }

  return (
    <div className="fade-up mx-auto max-w-4xl space-y-8">
      <header className="border-b border-line pb-6">
        <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">设置</h1>
        <p className="mt-2 text-[15px] text-muted">
          管理工作台外观与导航偏好、兴趣档案数据源、账户安全与全量数据备份。
        </p>
      </header>

      <Tabs variant="segmented" size="md" value={activeTab} onValueChange={switchTab} className="space-y-6">
        <TabsList className="w-full overflow-x-auto sm:w-fit">
          {SETTINGS_TABS.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              <tab.icon className="size-3.5" />
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="general" className="space-y-8">
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="size-4 text-[var(--accent)]" />
              <div>
                <h2 className="display text-2xl">外观主题</h2>
                <p className="text-xs text-muted">深浅色自动联动侧边栏与全部页面，点击或拖动玻璃开关即可切换。</p>
              </div>
            </div>
            <GlassThemeToggle />
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="display text-2xl">工作台与导航偏好</h2>
                <p className="mt-1 text-xs text-muted">
                  自定义工作台名称、登录后的默认着陆页与侧边栏默认展开状态。
                </p>
              </div>
              <Button size="sm" variant="accent" onClick={saveGeneralSettings} disabled={savingGeneral}>
                {savingGeneral ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
                )}
                保存通用偏好
              </Button>
            </div>

            <div className="surface-card divide-y divide-line px-5">
              <div className="grid gap-4 py-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="workbench-display-name" className="text-xs font-medium text-ink">
                    工作台名称
                  </Label>
                  <Input
                    id="workbench-display-name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Anon Life"
                    maxLength={40}
                  />
                  <p className="text-xs text-muted">展示在今日总览抬头与导航栏辅助标识中，留空恢复 Anon Life。</p>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-ink">登录后默认首页</Label>
                  <Select
                    value={defaultHome}
                    onValueChange={setDefaultHome}
                    options={[...DEFAULT_HOME_OPTIONS]}
                    aria-label="登录后默认首页"
                  />
                  <p className="text-xs text-muted">未指定跳转目标时，登录成功自动进入该页面。</p>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-start gap-2">
                <LayoutGrid className="mt-1 size-4 shrink-0 text-[var(--accent)]" />
                <div>
                  <h2 className="display text-2xl">工作台模块显隐</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    当前已开启 {enabledModuleCount} / {WORKBENCH_MODULES.length} 个模块；关闭后将同步从侧边栏、首页矩阵与 ⌘K 导航中隐藏（仅影响入口展示，不删除已有数据）。
                  </p>
                </div>
              </div>
              {hiddenModules.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setHiddenModules([])}
                >
                  <RotateCcw className="size-3.5" />
                  全部显示
                </Button>
              ) : null}
            </div>

            <div className="surface-card space-y-5 p-5">
              {WORKBENCH_MODULE_GROUPS.map((group) => {
                const items = WORKBENCH_MODULES.filter((m) => m.group === group.key);
                return (
                  <div key={group.key} className="space-y-2.5">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
                      {group.label}
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {items.map((mod) => {
                        const visible = !hiddenSet.has(mod.id);
                        return (
                          <div
                            key={mod.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/40 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ink">{mod.label}</p>
                              <p className="truncate text-xs text-muted">{mod.desc}</p>
                            </div>
                            <Switch
                              checked={visible}
                              onCheckedChange={(checked) => toggleModuleVisibility(mod.id, checked)}
                              aria-label={`切换显示${mod.label}`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-between border-t border-line pt-4">
                <span className="text-xs text-muted">调整后点击「保存通用偏好」立即生效。</span>
                <Button size="sm" variant="accent" onClick={saveGeneralSettings} disabled={savingGeneral}>
                  {savingGeneral ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Check className="size-3.5" />
                  )}
                  保存通用偏好
                </Button>
              </div>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="archive" className="space-y-10">
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="display text-2xl">数据源</h2>
                <p className="mt-1 text-xs text-muted">
                  API Key 仅保存在服务端并使用 AES-256-GCM 加密入库；待配置数据源默认展开，留空密钥不会被修改。
                </p>
              </div>
              <Button size="sm" variant="accent" onClick={saveArchiveSettings} disabled={savingArchive}>
                {savingArchive ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
                )}
                保存兴趣档案设置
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
                    <div key={provider.id} className="surface-card overflow-hidden">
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
                              provider.configured || !provider.requiresKey
                                ? "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]"
                                : "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--primitive-warning)]",
                            )}
                          >
                            <CircleDot className="size-2.5" />
                            {provider.configured || !provider.requiresKey ? "可用" : "待配置"}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isDirty ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void saveProvider(provider)}
                              disabled={isSavingThis || savingArchive}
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
                            "grid gap-4 border-t border-line bg-surface-2/30 px-4 py-4",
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
                                  className="normal-case tracking-normal text-xs font-medium text-ink"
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
                                          <Check className="size-3.5 text-[var(--primitive-success)]" />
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
                                        className="grid size-7 place-items-center rounded-md text-[var(--primitive-warning)] transition-colors hover:bg-surface-2"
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
                                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                                      >
                                        <X className="size-3.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                                <p
                                  className={cn(
                                    "text-xs",
                                    isCleared ? "text-[var(--primitive-warning)]" : "text-muted",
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
                    className="surface-card flex items-center justify-between px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-ink">{provider.label}</p>
                      <p className="truncate text-xs text-muted">
                        {COMPACT_PROVIDER_NOTES[provider.id] ?? (provider.supports.join(" · ") || "免配置元数据")}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] px-2 py-0.5 text-[11px] text-[var(--primitive-success)]">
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
            <h2 className="display text-2xl">同步与年度目标</h2>
            <div className="surface-card divide-y divide-line px-4">
              <Row label="每日同步 Steam 时长" hint="每日一次，只更新累计时长与成就，不生成日志">
                <Switch checked={steamDaily} onCheckedChange={setSteamDaily} />
              </Row>
              <Row label="每周刷新连载元数据" hint="针对连载中的剧集与新番">
                <Switch checked={metadataWeekly} onCheckedChange={setMetadataWeekly} />
              </Row>
              <Row label="年度阅读目标" hint="用于兴趣档案统计页的阅读进度环">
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
        </TabsContent>

        <TabsContent value="security" className="space-y-10">
          <section className="space-y-4">
            <div>
              <h2 className="display flex items-center gap-2 text-2xl">
                <ShieldCheck className="size-5" /> 管理员密码
              </h2>
              <p className="mt-1 text-xs text-muted">
                修改密码会递增会话版本号并立即吊销全部已签发的旧会话；同时当前会话保持有效。
              </p>
            </div>
            <div className="surface-card p-5">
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

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="display flex items-center gap-2 text-2xl">
                  <Film className="size-5" /> TikHub 视频解析 API
                </h2>
                <p className="mt-1 text-xs text-muted">
                  用于「专注与金币 → 沉浸专注模式」解析哔哩哔哩、抖音、YouTube 视频背景流；密钥使用 AES-256-GCM 加密存库（或通过环境变量 TIKHUB_API_KEY 注入）。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]",
                    tikhubConfigured
                      ? "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]"
                      : "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--primitive-warning)]",
                  )}
                >
                  <CircleDot className="size-2.5" />
                  {tikhubConfigured ? "已配置" : "待配置"}
                </span>
                <a
                  href="https://docs.tikhub.io/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-ink"
                >
                  接口文档
                  <ExternalLink className="size-3" />
                </a>
              </div>
            </div>

            <div className="surface-card space-y-4 p-5">
              <div className="space-y-1.5">
                <Label htmlFor="setting-tikhub-key" className="text-xs font-medium text-ink">
                  TikHub API Key
                </Label>
                <div className="relative">
                  <Input
                    id="setting-tikhub-key"
                    type={tikhubRevealed ? "text" : "password"}
                    value={tikhubDraft}
                    onChange={(event) => {
                      setTikhubCleared(false);
                      setTikhubDraft(event.target.value);
                    }}
                    placeholder={
                      tikhubCleared
                        ? "保存后将清除已存储的 API Key"
                        : tikhubConfigured
                          ? tikhubMaskedValue
                          : "粘贴你的 TikHub Bearer API Key（留空则不修改）"
                    }
                    autoComplete="off"
                    className="pr-24"
                  />
                  <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => setTikhubRevealed((prev) => !prev)}
                      title={tikhubRevealed ? "隐藏明文" : "显示明文"}
                      aria-label={tikhubRevealed ? "隐藏明文" : "显示明文"}
                      className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      {tikhubRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    {tikhubDraft ? (
                      <button
                        type="button"
                        onClick={() => void copyValue("tikhub.apiKey", tikhubDraft)}
                        title="复制"
                        aria-label="复制 TikHub API Key"
                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        {copiedKey === "tikhub.apiKey" ? (
                          <Check className="size-3.5 text-[var(--primitive-success)]" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    ) : null}
                    {tikhubCleared ? (
                      <button
                        type="button"
                        onClick={() => setTikhubCleared(false)}
                        title="撤销清除"
                        aria-label="撤销清除 TikHub API Key"
                        className="grid size-7 place-items-center rounded-md text-[var(--primitive-warning)] transition-colors hover:bg-surface-2"
                      >
                        <RotateCcw className="size-3.5" />
                      </button>
                    ) : tikhubDraft || tikhubConfigured ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (tikhubDraft) {
                            setTikhubDraft("");
                          } else if (tikhubConfigured) {
                            setTikhubCleared(true);
                          }
                        }}
                        title="清除配置"
                        aria-label="清除 TikHub API Key"
                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <p
                  className={cn(
                    "text-xs",
                    tikhubCleared ? "text-[var(--primitive-warning)]" : "text-muted",
                  )}
                >
                  {tikhubCleared
                    ? "已标记清空，点击「保存 Key」后生效。"
                    : "不会在页面回显完整密钥；支持直接填写后先点「测试连接」验证有效性。"}
                </p>
              </div>

              {tikhubTestInfo ? (
                <div className="rounded-xl border border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] px-3.5 py-2.5 text-xs text-[var(--primitive-success)]">
                  连接正常
                  {tikhubTestInfo.apiKeyName ? ` · 密钥名：${tikhubTestInfo.apiKeyName}` : ""}
                  {tikhubTestInfo.email ? ` · 账号：${tikhubTestInfo.email}` : ""}
                  {typeof tikhubTestInfo.balance === "number"
                    ? ` · 当前余额：$${tikhubTestInfo.balance.toFixed(3)}`
                    : ""}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void testTikHubKey()}
                  disabled={tikhubTesting || tikhubSaving || (!tikhubDraft.trim() && !tikhubConfigured)}
                >
                  {tikhubTesting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <PlugZap className="size-3.5" />
                  )}
                  测试连接
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  onClick={() => void saveTikHubKey()}
                  disabled={tikhubSaving || (!tikhubDraft.trim() && !tikhubCleared)}
                >
                  {tikhubSaving ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Check className="size-3.5" />
                  )}
                  保存 Key
                </Button>
              </div>

              <div className="space-y-1.5 border-t border-line/70 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="setting-bili-cookie" className="text-xs font-medium text-ink">
                    B 站 Cookie（可选 · 解锁 720P / 1080P / 4K 高清）
                  </Label>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]",
                      biliCookieConfigured
                        ? "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]"
                        : "border-line bg-surface-2 text-muted",
                    )}
                  >
                    {biliCookieConfigured ? "已配置" : "未配置"}
                  </span>
                </div>
                <div className="relative">
                  <Input
                    id="setting-bili-cookie"
                    type={biliCookieRevealed ? "text" : "password"}
                    value={biliCookieDraft}
                    onChange={(event) => {
                      setBiliCookieCleared(false);
                      setBiliCookieDraft(event.target.value);
                    }}
                    placeholder={
                      biliCookieCleared
                        ? "保存后将清除已存储的 B 站 Cookie"
                        : biliCookieConfigured
                          ? biliCookieMaskedValue
                          : "可选：粘贴包含 SESSDATA 的 B 站 Cookie（留空默认 480P）"
                    }
                    autoComplete="off"
                    className="pr-20"
                  />
                  <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => setBiliCookieRevealed((prev) => !prev)}
                      title={biliCookieRevealed ? "隐藏明文" : "显示明文"}
                      aria-label={biliCookieRevealed ? "隐藏明文" : "显示明文"}
                      className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                    >
                      {biliCookieRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    {biliCookieCleared ? (
                      <button
                        type="button"
                        onClick={() => setBiliCookieCleared(false)}
                        title="撤销清除"
                        aria-label="撤销清除 B 站 Cookie"
                        className="grid size-7 place-items-center rounded-md text-[var(--primitive-warning)] transition-colors hover:bg-surface-2"
                      >
                        <RotateCcw className="size-3.5" />
                      </button>
                    ) : biliCookieDraft || biliCookieConfigured ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (biliCookieDraft) {
                            setBiliCookieDraft("");
                          } else if (biliCookieConfigured) {
                            setBiliCookieCleared(true);
                          }
                        }}
                        title="清除配置"
                        aria-label="清除 B 站 Cookie"
                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
                {biliCookieInfo ? (
                  <div className="rounded-xl border border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] px-3 py-2 text-xs text-[var(--primitive-success)]">
                    B 站登录有效
                    {biliCookieInfo.uname ? ` · 昵称：${biliCookieInfo.uname}` : ""}
                    {biliCookieInfo.isVip
                      ? ` · ${biliCookieInfo.vipLabel || "大会员"}（可解锁 1080P+ / 1080P60 / 4K）`
                      : " · 普通登录账号（可解锁 720P / 1080P）"}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <p
                    className={cn(
                      "text-xs",
                      biliCookieCleared ? "text-[var(--primitive-warning)]" : "text-muted",
                    )}
                  >
                    {biliCookieCleared
                      ? "已标记清空，点击「保存 Cookie」后生效。"
                      : "支持直接粘贴裸 SESSDATA 值（保存时自动补全 SESSDATA=）或完整 Cookie，保存后自动清除旧 480P 缓存。"}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void testBiliCookie()}
                      disabled={
                        biliCookieTesting ||
                        biliCookieSaving ||
                        (!biliCookieDraft.trim() && !biliCookieConfigured)
                      }
                    >
                      {biliCookieTesting ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <PlugZap className="size-3.5" />
                      )}
                      验证 Cookie
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void saveBiliCookie()}
                      disabled={biliCookieSaving || (!biliCookieDraft.trim() && !biliCookieCleared)}
                    >
                      {biliCookieSaving ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      保存 Cookie
                    </Button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    aria-expanded={biliGuideOpen}
                    onClick={() => setBiliGuideOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] transition-opacity hover:opacity-80"
                  >
                    <ChevronDown
                      className={cn(
                        "size-3.5 transition-transform duration-200",
                        biliGuideOpen && "rotate-180",
                      )}
                    />
                    如何获取 B 站 Cookie？（含详细操作步骤）
                  </button>

                  {biliGuideOpen ? (
                    <div className="mt-2.5 space-y-3 rounded-xl border border-line bg-surface-2/45 p-3.5 text-xs leading-relaxed text-muted">
                      <div className="space-y-1">
                        <p className="font-medium text-ink">方式一（推荐 · 仅复制 SESSDATA，最简洁安全）</p>
                        <ol className="list-decimal space-y-1 pl-4">
                          <li>
                            用电脑浏览器打开并登录{" "}
                            <span className="font-mono text-ink">www.bilibili.com</span>（确保右上角已显示头像）。
                          </li>
                          <li>
                            在 B 站页面按 <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">F12</kbd>（Mac 按{" "}
                            <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">⌘+⌥+I</kbd>）打开开发者工具。
                          </li>
                          <li>
                            切换到顶部 <strong className="text-ink">Application（应用）</strong> 标签（若看不到可点击右侧 <span className="font-mono">&gt;&gt;</span> 折叠菜单）。
                          </li>
                          <li>
                            在左侧栏展开 <strong className="text-ink">Storage → Cookies</strong>，点击{" "}
                            <span className="font-mono text-ink">https://www.bilibili.com</span>。
                          </li>
                          <li>
                            在右侧列表中找到名称为 <span className="font-mono font-medium text-ink">SESSDATA</span> 的那一行，双击其 <strong className="text-ink">Value（值）</strong> 完整复制。
                          </li>
                          <li>
                            按下方格式拼接后粘贴到上面输入框并点击「保存 Cookie」：
                            <code className="mt-1 block overflow-x-auto rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink">
                              SESSDATA=粘贴你复制的值
                            </code>
                          </li>
                        </ol>
                      </div>

                      <div className="space-y-1 border-t border-line/60 pt-2.5">
                        <p className="font-medium text-ink">方式二（通过网络请求复制完整 Cookie）</p>
                        <ol className="list-decimal space-y-1 pl-4">
                          <li>
                            在开发者工具切到 <strong className="text-ink">Network（网络）</strong> 标签，按{" "}
                            <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">F5</kbd> 刷新一次 B 站首页。
                          </li>
                          <li>
                            任意点开一条域名为 <span className="font-mono">www.bilibili.com</span> 的请求，右侧切到 <strong className="text-ink">Headers（标头）</strong>。
                          </li>
                          <li>
                            向下滚动找到 <strong className="text-ink">Request Headers（请求标头）</strong> 中的{" "}
                            <span className="font-mono font-medium text-ink">Cookie:</span> 整行值，完整复制并粘贴到上方输入框保存即可。
                          </li>
                        </ol>
                      </div>

                      <p className="border-t border-line/60 pt-2 text-[11px] text-muted">
                        说明：普通 B 站登录 Cookie 可解锁 720P / 1080P；大会员账号 Cookie 可额外解锁 1080P+ / 1080P60 / 4K。Cookie 经服务端 AES-256-GCM 加密保存，请勿泄露给他人；如退出登录导致失效，重新按上述步骤复制覆盖即可。
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <ApiTokensPanel initialTokens={apiTokens} />
        </TabsContent>

        <TabsContent value="data" className="space-y-6">
          <section className="space-y-4">
            <div>
              <h2 className="display text-2xl">全量备份（工作台 + 兴趣档案）</h2>
              <p className="mt-1 text-xs text-muted">
                导出包含 M1–M3 全部工作台数据与兴趣档案全部数据的 JSON 备份文件，保存在你自己的数据库体系内可随时迁移恢复。
              </p>
            </div>

            <div className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Archive className="size-4 text-[var(--accent)]" />
                  <p className="text-sm font-medium text-ink">完整工作台 JSON 备份（v3）</p>
                </div>
                <p className="text-xs leading-relaxed text-muted">
                  包含日历待办、Memos、长文档、OKR 目标、项目、习惯打卡、周期复盘、财务流水与预算、物品台账、健康记录、专注与金币商店，以及全部兴趣档案表（不含加密 API Key 与 Token 哈希）。
                </p>
              </div>
              <Button asChild size="sm" variant="accent" className="shrink-0">
                <a href="/api/export?format=json" download>
                  <Download className="size-3.5" />
                  下载全量 JSON
                </a>
              </Button>
            </div>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="display text-2xl">兴趣档案分库导出</h2>
              <p className="mt-1 text-xs text-muted">
                单独导出游戏、影视、动漫或书籍库的 JSON 结构化备份，或导出适合电子表格分析的 CSV 明细表。
              </p>
            </div>

            <div className="surface-card p-5">
              <div className="flex flex-wrap gap-2">
                <ExportMenuButton format="json" label="按库导出 JSON" />
                <ExportMenuButton format="csv" label="导出 CSV" />
              </div>
            </div>
          </section>
        </TabsContent>
      </Tabs>

      <p className="border-t border-line pt-6 text-center text-xs text-muted/70">
        {displayName || "Anon Life"} · 个人生活工作台 · 单用户自托管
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
            {format === "json" ? "导出全量备份（含工作台）" : "导出全部档案 CSV"}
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
    <div className="surface-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">{label}</span>
        <Badge variant={account ? "section" : "outline"}>{account ? "已关联" : "未关联"}</Badge>
      </div>
      {account ? (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-2.5">
            {account.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageSrc(account.avatarUrl)}
                alt=""
                width={32}
                height={32}
                loading="lazy"
                decoding="async"
                className="size-8 rounded-full border border-line"
              />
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
            <span className="text-xs text-muted">仅解除账号绑定，不会删除已导入记录</span>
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
                  variant="danger"
                  disabled={unlinking}
                  onClick={() => {
                    setConfirming(false);
                    onUnlink();
                  }}
                  className="h-7 px-2 text-[11px]"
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
                className="h-7 shrink-0 px-2.5 text-[11px] text-muted hover:text-[var(--apple-red)]"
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
