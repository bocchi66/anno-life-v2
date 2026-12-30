"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  Copy,
  Edit3,
  Package,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { AssetKind, AssetStatus } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ASSET_STATUS_TONE_META,
  DEFAULT_ASSET_CONFIG,
  resolveAssetKindLabel,
  resolveAssetStatusOption,
} from "@/lib/asset-config";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { AssetSettingsDialog } from "./asset-settings-dialog";
import {
  formatYuan,
  type AssetConfigBundle,
  type AssetItem,
  type AssetsSummaryData,
} from "./types";

type SortKey = "purchaseDate" | "dailyCost" | "purchasePrice" | "holdingDays";

function diffDaysLocal(startYmd: string, endYmd: string): number {
  const sm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startYmd);
  const em = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endYmd);
  if (!sm || !em) return 1;
  const sMs = Date.UTC(Number(sm[1]), Number(sm[2]) - 1, Number(sm[3]));
  const eMs = Date.UTC(Number(em[1]), Number(em[2]) - 1, Number(em[3]));
  return Math.max(1, Math.floor((eMs - sMs) / 86_400_000) + 1);
}

const DEFAULT_CONFIG_BUNDLE: AssetConfigBundle = {
  config: DEFAULT_ASSET_CONFIG,
  kindUsage: {},
  categoryUsage: {},
  statusUsage: {},
  unmanagedKinds: [],
  unmanagedCategories: [],
  unmanagedStatuses: [],
};

export function AssetsWorkspace({
  todayYmd,
  initialItems,
  initialSummary,
  initialConfigBundle = DEFAULT_CONFIG_BUNDLE,
}: {
  todayYmd: string;
  initialItems: AssetItem[];
  initialSummary: AssetsSummaryData;
  initialConfigBundle?: AssetConfigBundle;
}) {
  const { openContextMenu } = useContextMenu();
  const [items, setItems] = useState<AssetItem[]>(initialItems);
  const [summary, setSummary] = useState<AssetsSummaryData>(initialSummary);
  const [configBundle, setConfigBundle] = useState<AssetConfigBundle>(initialConfigBundle);
  const [loading, setLoading] = useState(false);

  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("purchaseDate");

  const config = configBundle.config;

  // Create / Edit dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<AssetItem | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AssetKind>(config.kinds[0]?.value ?? "long_term");
  const [status, setStatus] = useState<AssetStatus>(config.statuses[0]?.value ?? "in_use");
  const [category, setCategory] = useState<string>(config.categories[0] ?? "数码硬件");
  const [brand, setBrand] = useState("");
  const [purchasePriceYuan, setPurchasePriceYuan] = useState("");
  const [resalePriceYuan, setResalePriceYuan] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayYmd);
  const [retiredDate, setRetiredDate] = useState("");
  const [warrantyUntil, setWarrantyUntil] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<AssetItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function refreshAssets(withConfig = true) {
    setLoading(true);
    try {
      const [assetsRes, nextBundle] = await Promise.all([
        apiFetch<{ items: AssetItem[]; summary: AssetsSummaryData }>("/api/assets"),
        withConfig
          ? apiFetch<AssetConfigBundle>("/api/assets/config")
          : Promise.resolve(null),
      ]);
      setItems(assetsRes.items);
      setSummary(assetsRes.summary);
      if (nextBundle) setConfigBundle(nextBundle);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "刷新物品列表失败");
    } finally {
      setLoading(false);
    }
  }

  const allCategoriesInView = useMemo(() => {
    const set = new Set<string>(config.categories);
    for (const item of items) set.add(item.category);
    return [...set];
  }, [config.categories, items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.brand?.toLowerCase().includes(q) ?? false) ||
        (item.note?.toLowerCase().includes(q) ?? false)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "dailyCost") return b.dailyCostCents - a.dailyCostCents;
      if (sortBy === "purchasePrice") return b.purchasePriceCents - a.purchasePriceCents;
      if (sortBy === "holdingDays") return b.holdingDays - a.holdingDays;
      return b.purchaseDate.localeCompare(a.purchaseDate);
    });
  }, [categoryFilter, items, kindFilter, statusFilter, query, sortBy]);

  const previewMetrics = useMemo(() => {
    const p = Number(purchasePriceYuan || "0");
    const r = Number(resalePriceYuan || "0");
    const pCents = Number.isFinite(p) && p >= 0 ? Math.round(p * 100) : 0;
    const rCents = Number.isFinite(r) && r >= 0 ? Math.round(r * 100) : 0;
    const endYmd = retiredDate.trim() || todayYmd;
    const days = diffDaysLocal(purchaseDate || todayYmd, endYmd);
    const net = Math.max(0, pCents - rCents);
    return {
      holdingDays: days,
      netCostCents: net,
      dailyCostCents: Math.round(net / days),
    };
  }, [purchaseDate, purchasePriceYuan, resalePriceYuan, retiredDate, todayYmd]);

  function openNew() {
    setEditing(null);
    setName("");
    setKind(config.kinds[0]?.value ?? "long_term");
    setStatus(config.statuses[0]?.value ?? "in_use");
    setCategory(config.categories[0] ?? "数码硬件");
    setBrand("");
    setPurchasePriceYuan("");
    setResalePriceYuan("");
    setPurchaseDate(todayYmd);
    setRetiredDate("");
    setWarrantyUntil("");
    setNote("");
    setDialogOpen(true);
  }

  function openEdit(item: AssetItem, presetRetire = false) {
    const firstInactiveStatus =
      config.statuses.find((s) => s.value === "sold")?.value ??
      config.statuses.find((s) => !s.countsAsActive)?.value ??
      item.status;

    setEditing(item);
    setName(item.name);
    setKind(item.kind);
    setStatus(presetRetire ? firstInactiveStatus : item.status);
    setCategory(item.category);
    setBrand(item.brand ?? "");
    setPurchasePriceYuan((item.purchasePriceCents / 100).toFixed(2));
    setResalePriceYuan(
      item.resalePriceCents !== null ? (item.resalePriceCents / 100).toFixed(2) : "",
    );
    setPurchaseDate(item.purchaseDate);
    setRetiredDate(presetRetire ? item.retiredDate ?? todayYmd : item.retiredDate ?? "");
    setWarrantyUntil(item.warrantyUntil ?? "");
    setNote(item.note ?? "");
    setDialogOpen(true);
  }

  async function submitAsset(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      toast.error("请输入物品名称");
      return;
    }
    const parsedPrice = Number(purchasePriceYuan);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      toast.error("请输入有效的购入价格");
      return;
    }
    const parsedResale = resalePriceYuan.trim() ? Number(resalePriceYuan) : null;
    if (parsedResale !== null && (!Number.isFinite(parsedResale) || parsedResale < 0)) {
      toast.error("请输入有效的转手回血金额");
      return;
    }
    if (retiredDate && retiredDate < purchaseDate) {
      toast.error("退役/出售日期不能早于购入日期");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        kind,
        status,
        category: category.trim() || config.categories[0] || "数码硬件",
        brand: brand.trim() || null,
        purchasePriceCents: Math.round(parsedPrice * 100),
        resalePriceCents: parsedResale !== null ? Math.round(parsedResale * 100) : null,
        purchaseDate,
        retiredDate: retiredDate.trim() || null,
        warrantyUntil: warrantyUntil.trim() || null,
        note: note.trim() || null,
      };
      if (editing) {
        await apiFetch(`/api/assets/${editing.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        toast.success("物品信息已更新");
      } else {
        await apiFetch("/api/assets", {
          method: "POST",
          ...jsonBody(payload),
        });
        toast.success("已添加物品");
      }
      setDialogOpen(false);
      await refreshAssets();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存物品失败");
    } finally {
      setSaving(false);
    }
  }

  async function quickUpdateAssetStatus(item: AssetItem, nextStatus: AssetStatus) {
    if (item.status === nextStatus) return;
    try {
      await apiFetch(`/api/assets/${item.id}`, {
        method: "PATCH",
        ...jsonBody({ status: nextStatus }),
      });
      await refreshAssets(false);
      const label = resolveAssetStatusOption(nextStatus, config).label;
      toast.success(`「${item.name}」已设为${label}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新物品状态失败");
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/assets/${deleting.id}`, { method: "DELETE" });
      setDeleting(null);
      toast.success("物品已删除");
      await refreshAssets();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteBusy(false);
    }
  }

  const maxCategoryNet = useMemo(
    () => summary.byCategory.reduce((max, c) => Math.max(max, c.totalNetCostCents), 100),
    [summary.byCategory],
  );

  const kindHeadline = useMemo(() => {
    const entries = config.kinds.slice(0, 2).map((k) => {
      const found = summary.byKind.find((b) => b.kind === k.value);
      return `${found?.count ?? 0} ${k.label.slice(0, 4)}`;
    });
    return entries.length > 0
      ? entries.join(" · ")
      : `${summary.longTermCount} 长期 · ${summary.shortTermCount} 短期`;
  }, [config.kinds, summary.byKind, summary.longTermCount, summary.shortTermCount]);

  // Ensure dialog selects preserve historical values even if removed from defaults
  const kindOptions = useMemo(() => {
    const list = config.kinds.map((k) => ({ value: k.value, label: k.label }));
    if (kind && !list.some((o) => o.value === kind)) {
      list.unshift({ value: kind, label: kind });
    }
    return list;
  }, [config.kinds, kind]);

  const statusOptions = useMemo(() => {
    const list = config.statuses.map((s) => ({ value: s.value, label: s.label }));
    if (status && !list.some((o) => o.value === status)) {
      list.unshift({ value: status, label: status });
    }
    return list;
  }, [config.statuses, status]);

  const categoryOptions = useMemo(() => {
    const list = config.categories.map((c) => ({ value: c, label: c }));
    if (category && !list.some((o) => o.value === category)) {
      list.unshift({ value: category, label: category });
    }
    return list;
  }, [category, config.categories]);

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">物品账户</h1>
          <p className="mt-2 text-sm text-muted">
            追踪长期耐用品与短期消耗/订阅资产，支持自定义资产类型、分类与状态并核算日均持有成本。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 className="size-4" />
            自定义设置
          </Button>
          <Button type="button" variant="accent" onClick={openNew}>
            <Plus className="size-4" />
            添加物品
          </Button>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">在役资产总值</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {formatYuan(summary.activePurchaseCents)}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            在役 {summary.activeCount} 件 · 全部 {summary.totalCount} 件
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">累计净成本</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {formatYuan(summary.totalNetCostCents)}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            购入 {formatYuan(summary.totalPurchaseCents)} · 已回血 {formatYuan(summary.totalResaleCents)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">综合日均持有成本</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">
            {formatYuan(summary.activeDailyCostCents)}
            <span className="ml-1 text-xs font-normal text-muted">/ 天</span>
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            含离役合计 {formatYuan(summary.allDailyCostCents)} / 天
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">结构分布与质保提醒</p>
          <p className="mt-2 truncate font-mono text-xl font-semibold tabular-nums text-ink sm:text-2xl">
            {kindHeadline}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {summary.expiringWarrantyCount > 0 ? (
              <span className="text-[var(--apple-orange)]">
                30 天内质保到期 {summary.expiringWarrantyCount} 件
              </span>
            ) : (
              "暂无近期质保到期"
            )}
          </p>
        </div>
      </section>

      {/* Category Distribution Bar */}
      {summary.byCategory.length > 0 ? (
        <section className="surface-card rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">分类净成本与日均分布</h2>
            <span className="text-xs text-muted">{summary.byCategory.length} 个分类</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summary.byCategory.map((cat) => {
              const pct = Math.min(100, Math.round((cat.totalNetCostCents / maxCategoryNet) * 100));
              return (
                <div
                  key={cat.category}
                  className="space-y-1.5 rounded-xl border border-line/70 bg-surface p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">
                      {cat.category} <span className="text-muted">({cat.count})</span>
                    </span>
                    <span className="font-mono tabular-nums text-ink">
                      {formatYuan(cat.totalNetCostCents)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted tabular-nums">
                    合计日均 {formatYuan(cat.dailyCostCents)} / 天
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Filter Toolbar */}
      <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {config.kinds.length <= 3 ? (
            <Tabs
              variant="segmented"
              size="sm"
              value={kindFilter}
              onValueChange={setKindFilter}
            >
              <TabsList>
                <TabsTrigger value="all">全部物品</TabsTrigger>
                {config.kinds.map((k) => (
                  <TabsTrigger key={k.value} value={k.value}>
                    {k.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setKindFilter("all")}
                className={cn(
                  "h-8 rounded-lg border px-2.5 text-xs transition-colors",
                  kindFilter === "all"
                    ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                全部类型
              </button>
              {config.kinds.map((k) => (
                <button
                  key={k.value}
                  type="button"
                  onClick={() => setKindFilter(k.value)}
                  className={cn(
                    "h-8 rounded-lg border px-2.5 text-xs transition-colors",
                    kindFilter === k.value
                      ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "h-8 rounded-lg border px-2.5 text-xs transition-colors",
                statusFilter === "all"
                  ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                  : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              全部状态
            </button>
            {config.statuses.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setStatusFilter(s.value)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors",
                  statusFilter === s.value
                    ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] font-medium text-[var(--accent)]"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    ASSET_STATUS_TONE_META[s.tone]?.dotClass ?? "bg-zinc-400",
                  )}
                />
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:w-48 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索物品名 / 品牌 / 备注"
              className="pl-8"
            />
          </div>
          <Select
            size="sm"
            value={categoryFilter}
            onValueChange={setCategoryFilter}
            options={[
              { value: "", label: "全部分类" },
              ...allCategoriesInView.map((c) => ({ value: c, label: c })),
            ]}
            className="w-32"
            aria-label="按分类筛选"
          />
          <Select
            size="sm"
            value={sortBy}
            onValueChange={(v) => setSortBy(v as SortKey)}
            options={[
              { value: "purchaseDate", label: "按购入日期" },
              { value: "dailyCost", label: "按日均成本" },
              { value: "purchasePrice", label: "按购入价格" },
              { value: "holdingDays", label: "按持有天数" },
            ]}
            className="w-34"
          />
        </div>
      </section>

      {/* Asset List */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" />}
          title={items.length === 0 ? "还没有记录任何物品" : "没有符合筛选条件的物品"}
          description={
            items.length === 0
              ? "把手机、电脑、家具、相机或年度会员录入进来，一眼看清每天真实持有成本。"
              : "尝试调整分类、状态筛选或搜索关键词。"
          }
          action={
            items.length === 0 ? (
              <Button type="button" onClick={openNew}>
                <Plus className="size-4" />
                录入第一件物品
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const statusMeta = resolveAssetStatusOption(item.status, config);
            const kindLabel = resolveAssetKindLabel(item.kind, config);
            return (
              <article
                key={item.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: item.name,
                    subtitle: `${kindLabel} · 日均 ${formatYuan(item.dailyCostCents)}`,
                    items: [
                      {
                        type: "item",
                        label: "编辑物品",
                        icon: <Edit3 />,
                        onSelect: () => openEdit(item),
                      },
                      {
                        type: "pills",
                        label: "状态切换",
                        options: config.statuses.slice(0, 5).map((st) => ({
                          value: st.value,
                          label: st.label,
                          active: item.status === st.value,
                          onSelect: () => void quickUpdateAssetStatus(item, st.value),
                        })),
                      },
                      {
                        type: "item",
                        label: "登记退役 / 卖出",
                        icon: <Archive />,
                        onSelect: () => openEdit(item, true),
                      },
                      {
                        type: "item",
                        label: "复制名称",
                        icon: <Copy />,
                        onSelect: () => {
                          void navigator.clipboard.writeText(item.name);
                          toast.success("已复制物品名称");
                        },
                      },
                      { type: "separator" },
                      {
                        type: "item",
                        label: "删除物品",
                        icon: <Trash2 />,
                        danger: true,
                        onSelect: () => setDeleting(item),
                      },
                    ],
                  });
                }}
                className="surface-card flex flex-col justify-between rounded-2xl p-4 transition-colors hover:border-line-strong"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
                            statusMeta.toneClass,
                          )}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="inline-flex items-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink">
                          {kindLabel}
                        </span>
                      </div>
                      <h3 className="mt-2 truncate text-base font-semibold text-ink">
                        {item.name}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                        <Tag className="size-3 shrink-0" />
                        <span>{item.category}</span>
                        {item.brand ? <span>· {item.brand}</span> : null}
                      </p>
                    </div>

                    <div className="shrink-0 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-right">
                      <p className="text-[10px] text-muted">日均成本</p>
                      <p className="font-mono text-sm font-semibold tabular-nums text-[var(--accent)]">
                        {formatYuan(item.dailyCostCents)}
                        <span className="text-[10px] font-normal text-muted">/天</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-line/70 bg-surface p-2.5 text-xs">
                    <div>
                      <p className="text-[11px] text-muted">购入价</p>
                      <p className="mt-0.5 font-mono font-medium tabular-nums text-ink">
                        {formatYuan(item.purchasePriceCents)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted">回血 / 净成本</p>
                      <p className="mt-0.5 font-mono font-medium tabular-nums text-ink">
                        {formatYuan(item.netCostCents)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted">持有天数</p>
                      <p className="mt-0.5 font-mono font-medium tabular-nums text-ink">
                        {item.holdingDays} 天
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-muted">
                    <div className="flex items-center justify-between tabular-nums">
                      <span>购入：{item.purchaseDate}</span>
                      {item.retiredDate ? <span>退役/转手：{item.retiredDate}</span> : null}
                    </div>
                    {item.resalePriceCents !== null && item.resalePriceCents > 0 ? (
                      <p className="tabular-nums text-[var(--primitive-success)]">
                        已回血 {formatYuan(item.resalePriceCents)}
                      </p>
                    ) : null}
                    {item.warrantyUntil ? (
                      <p className="flex items-center gap-1 tabular-nums">
                        <ShieldCheck className="size-3.5 shrink-0" />
                        <span>
                          质保至 {item.warrantyUntil}
                          {item.warrantyActive === true && item.warrantyDaysLeft !== null
                            ? `（剩余 ${item.warrantyDaysLeft} 天）`
                            : "（已过保）"}
                        </span>
                      </p>
                    ) : null}
                    {item.note ? (
                      <p className="line-clamp-2 pt-0.5 text-muted/90">{item.note}</p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-line/70 pt-3">
                  {statusMeta.countsAsActive ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => openEdit(item, true)}
                      disabled={loading}
                    >
                      <Archive className="size-3.5" />
                      退役/转手
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => openEdit(item)}
                    disabled={loading}
                  >
                    <Edit3 className="size-3.5" />
                    编辑
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-[var(--apple-red)] hover:text-[var(--apple-red)]"
                    onClick={() => setDeleting(item)}
                    aria-label={`删除 ${item.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Create / Edit Asset Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? "编辑物品" : "添加物品"}
          description="系统会自动根据购入价、回血金额与持有天数计算每日持有成本。"
          className="max-w-lg"
        >
          <form onSubmit={submitAsset} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="asset-name">物品名称</Label>
                <Input
                  id="asset-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：MacBook Pro M4 / Sony A7C2"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>资产类型</Label>
                <Select
                  value={kind}
                  onValueChange={setKind}
                  options={kindOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label>当前状态</Label>
                <Select
                  value={status}
                  onValueChange={setStatus}
                  options={statusOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-category">分类</Label>
                <Select
                  value={category}
                  onValueChange={setCategory}
                  options={categoryOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-brand">品牌 / 型号（可选）</Label>
                <Input
                  id="asset-brand"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="例如：Apple / Sony"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-price">购入价格（元）</Label>
                <Input
                  id="asset-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={purchasePriceYuan}
                  onChange={(e) => setPurchasePriceYuan(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-resale">转手回血（元，可选）</Label>
                <Input
                  id="asset-resale"
                  type="number"
                  step="0.01"
                  min="0"
                  value={resalePriceYuan}
                  onChange={(e) => setResalePriceYuan(e.target.value)}
                  placeholder="未出售留空"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-purchase-date">购入日期</Label>
                <Input
                  id="asset-purchase-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-retired-date">退役 / 出售日期（可选）</Label>
                <Input
                  id="asset-retired-date"
                  type="date"
                  value={retiredDate}
                  onChange={(e) => setRetiredDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="asset-warranty">质保截止日期（可选）</Label>
                <Input
                  id="asset-warranty"
                  type="date"
                  value={warrantyUntil}
                  onChange={(e) => setWarrantyUntil(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="asset-note">备注（可选）</Label>
                <Input
                  id="asset-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="购买渠道、配置规格、闲鱼出价记录等"
                />
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span className="text-muted">实时成本预览</span>
                <span className="font-mono text-ink">
                  持有 {previewMetrics.holdingDays} 天 · 净成本 {formatYuan(previewMetrics.netCostCents)} ·{" "}
                  <strong className="text-[var(--accent)]">
                    {formatYuan(previewMetrics.dailyCostCents)} / 天
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={saving}>
                {saving ? "保存中…" : editing ? "保存修改" : "添加物品"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AssetSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        bundle={configBundle}
        onConfigUpdated={(nextBundle) => {
          setConfigBundle(nextBundle);
          if (
            kindFilter !== "all" &&
            !nextBundle.config.kinds.some((k) => k.value === kindFilter)
          ) {
            setKindFilter("all");
          }
          if (
            statusFilter !== "all" &&
            !nextBundle.config.statuses.some((s) => s.value === statusFilter)
          ) {
            setStatusFilter("all");
          }
          if (
            categoryFilter &&
            !nextBundle.config.categories.includes(categoryFilter)
          ) {
            setCategoryFilter("");
          }
          void refreshAssets(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="确认删除物品？"
        description={deleting ? `将永久移除「${deleting.name}」的持有记录，此操作不可撤销。` : undefined}
        confirmLabel="删除"
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
