"use client";

import { useState } from "react";
import { Check, Edit3, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ASSET_STATUS_TONE_KEYS,
  ASSET_STATUS_TONE_META,
  type AssetStatusTone,
} from "@/lib/asset-config";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import type { AssetConfigBundle } from "./types";

type AssetSettingsTab = "kinds" | "categories" | "statuses";

export function AssetSettingsDialog({
  open,
  onOpenChange,
  bundle,
  onConfigUpdated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bundle: AssetConfigBundle;
  onConfigUpdated: (next: AssetConfigBundle) => void;
}) {
  const [tab, setTab] = useState<AssetSettingsTab>("kinds");
  const [busy, setBusy] = useState(false);

  // Kinds state
  const [newKindLabel, setNewKindLabel] = useState("");
  const [editingKindValue, setEditingKindValue] = useState<string | null>(null);
  const [renameKindLabel, setRenameKindLabel] = useState("");
  const [deletingKindValue, setDeletingKindValue] = useState<string | null>(null);
  const [migrateKindTo, setMigrateKindTo] = useState("");

  // Categories state
  const [newCategory, setNewCategory] = useState("");
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [renameCategoryVal, setRenameCategoryVal] = useState("");
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);
  const [migrateCategoryTo, setMigrateCategoryTo] = useState("");

  // Statuses state
  const [newStatusLabel, setNewStatusLabel] = useState("");
  const [newStatusTone, setNewStatusTone] = useState<AssetStatusTone>("green");
  const [newStatusActive, setNewStatusActive] = useState(true);
  const [editingStatusValue, setEditingStatusValue] = useState<string | null>(null);
  const [editStatusLabel, setEditStatusLabel] = useState("");
  const [editStatusTone, setEditStatusTone] = useState<AssetStatusTone>("green");
  const [editStatusActive, setEditStatusActive] = useState(true);
  const [deletingStatusValue, setDeletingStatusValue] = useState<string | null>(null);
  const [migrateStatusTo, setMigrateStatusTo] = useState("");

  const {
    config,
    kindUsage,
    categoryUsage,
    statusUsage,
    unmanagedKinds,
    unmanagedCategories,
    unmanagedStatuses,
  } = bundle;

  async function runAction(
    payload: Record<string, unknown>,
    successMsg: string,
  ): Promise<boolean> {
    setBusy(true);
    try {
      const next = await apiFetch<AssetConfigBundle>("/api/assets/config", {
        method: "PATCH",
        ...jsonBody(payload),
      });
      onConfigUpdated(next);
      toast.success(successMsg);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存物品设置失败");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAddKind(e: React.FormEvent) {
    e.preventDefault();
    const label = newKindLabel.trim();
    if (!label) return;
    if (await runAction({ action: "addKind", label }, `已添加资产类型「${label}」`)) {
      setNewKindLabel("");
    }
  }

  async function handleRenameKind(value: string) {
    const label = renameKindLabel.trim();
    if (!label) {
      setEditingKindValue(null);
      return;
    }
    if (
      await runAction(
        { action: "renameKind", value, label },
        `已更新资产类型为「${label}」`,
      )
    ) {
      setEditingKindValue(null);
    }
  }

  async function handleDeleteKind(value: string) {
    const target = migrateKindTo || config.kinds.find((k) => k.value !== value)?.value || "";
    if (!target) return;
    if (
      await runAction(
        { action: "deleteKind", value, migrateTo: target },
        "已删除资产类型并迁移关联物品",
      )
    ) {
      setDeletingKindValue(null);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    if (await runAction({ action: "addCategory", name }, `已添加分类「${name}」`)) {
      setNewCategory("");
    }
  }

  async function handleRenameCategory(from: string) {
    const to = renameCategoryVal.trim();
    if (!to || to === from) {
      setEditingCategory(null);
      return;
    }
    if (
      await runAction(
        { action: "renameCategory", from, to },
        `已更新分类为「${to}」`,
      )
    ) {
      setEditingCategory(null);
    }
  }

  async function handleDeleteCategory(name: string) {
    const target =
      migrateCategoryTo || config.categories.find((c) => c !== name) || "其他";
    if (
      await runAction(
        { action: "deleteCategory", name, migrateTo: target },
        `已删除分类「${name}」并完成迁移`,
      )
    ) {
      setDeletingCategory(null);
    }
  }

  async function handleAddStatus(e: React.FormEvent) {
    e.preventDefault();
    const label = newStatusLabel.trim();
    if (!label) return;
    if (
      await runAction(
        {
          action: "addStatus",
          label,
          tone: newStatusTone,
          countsAsActive: newStatusActive,
        },
        `已添加状态「${label}」`,
      )
    ) {
      setNewStatusLabel("");
      setNewStatusTone("green");
      setNewStatusActive(true);
    }
  }

  async function handleUpdateStatus(value: string) {
    const label = editStatusLabel.trim();
    if (!label) return;
    if (
      await runAction(
        {
          action: "updateStatus",
          value,
          label,
          tone: editStatusTone,
          countsAsActive: editStatusActive,
        },
        `已更新状态「${label}」`,
      )
    ) {
      setEditingStatusValue(null);
    }
  }

  async function handleDeleteStatus(value: string) {
    const target =
      migrateStatusTo || config.statuses.find((s) => s.value !== value)?.value || "";
    if (!target) return;
    if (
      await runAction(
        { action: "deleteStatus", value, migrateTo: target },
        "已删除状态并迁移关联物品",
      )
    ) {
      setDeletingStatusValue(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          setEditingKindValue(null);
          setDeletingKindValue(null);
          setEditingCategory(null);
          setDeletingCategory(null);
          setEditingStatusValue(null);
          setDeletingStatusValue(null);
        }
      }}
    >
      <DialogContent title="物品自定义设置" className="max-w-2xl">
        <div className="space-y-4">
          <Tabs
            variant="segmented"
            size="sm"
            value={tab}
            onValueChange={(v) => setTab(v as AssetSettingsTab)}
          >
            <TabsList>
              <TabsTrigger value="kinds">资产类型 ({config.kinds.length})</TabsTrigger>
              <TabsTrigger value="categories">分类 ({config.categories.length})</TabsTrigger>
              <TabsTrigger value="statuses">当前状态 ({config.statuses.length})</TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === "kinds" ? (
            <div className="space-y-4">
              <form onSubmit={handleAddKind} className="flex items-center gap-2">
                <Input
                  value={newKindLabel}
                  onChange={(e) => setNewKindLabel(e.target.value)}
                  placeholder="输入新资产类型，例如：数字版权、收藏品…"
                  className="flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  loading={busy}
                  disabled={!newKindLabel.trim()}
                >
                  <Plus className="size-3.5" /> 添加类型
                </Button>
              </form>

              <p className="text-xs text-muted">
                重命名不会影响已有物品绑定；删除类型时可将关联物品一键迁移到其它类型。
              </p>

              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {config.kinds.map((k) => {
                  const count = kindUsage[k.value] ?? 0;
                  const isEditing = editingKindValue === k.value;
                  const isDeleting = deletingKindValue === k.value;
                  const migrateOptions = config.kinds
                    .filter((item) => item.value !== k.value)
                    .map((item) => ({ value: item.value, label: `迁移至「${item.label}」` }));

                  return (
                    <li key={k.value} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Input
                            autoFocus
                            value={renameKindLabel}
                            onChange={(e) => setRenameKindLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleRenameKind(k.value);
                              } else if (e.key === "Escape") {
                                setEditingKindValue(null);
                              }
                            }}
                            className="h-8 flex-1 text-sm"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="accent"
                            loading={busy}
                            onClick={() => void handleRenameKind(k.value)}
                          >
                            <Check className="size-3.5" /> 保存
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingKindValue(null)}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">
                              {k.label}
                            </span>
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                              {count} 件
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingKindValue(null);
                                setEditingKindValue(k.value);
                                setRenameKindLabel(k.label);
                              }}
                              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                              aria-label={`编辑类型 ${k.label}`}
                              title="重命名"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {config.kinds.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingKindValue(null);
                                  const defaultTarget =
                                    config.kinds.find((item) => item.value !== k.value)?.value ?? "";
                                  setMigrateKindTo(defaultTarget);
                                  setDeletingKindValue(isDeleting ? null : k.value);
                                }}
                                className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-[var(--apple-red)]"
                                aria-label={`删除类型 ${k.label}`}
                                title="删除类型"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}

                      {isDeleting ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 p-2.5 text-xs">
                          <span className="text-muted">
                            {count > 0 ? `将关联的 ${count} 件物品迁移到：` : "确认删除该资产类型？"}
                          </span>
                          <div className="flex items-center gap-2">
                            {count > 0 ? (
                              <Select
                                value={migrateKindTo}
                                onChange={setMigrateKindTo}
                                size="sm"
                                className="w-[165px]"
                                options={migrateOptions}
                              />
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDeletingKindValue(null)}
                            >
                              取消
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              loading={busy}
                              onClick={() => void handleDeleteKind(k.value)}
                            >
                              确认删除
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {unmanagedKinds.length > 0 ? (
                <UnmanagedSection
                  title="历史物品中的未收录资产类型："
                  items={unmanagedKinds.map((u) => ({ key: u.value, label: u.value, count: u.count }))}
                  busy={busy}
                  fallbackLabel={config.kinds[0]?.label ?? "默认类型"}
                  onAdopt={(key) =>
                    void runAction({ action: "renameKind", value: key, label: key }, `已收录「${key}」`)
                  }
                  onMerge={(key) =>
                    void runAction(
                      {
                        action: "deleteKind",
                        value: key,
                        migrateTo: config.kinds[0]?.value ?? "long_term",
                      },
                      `已将「${key}」归并`,
                    )
                  }
                />
              ) : null}
            </div>
          ) : tab === "categories" ? (
            <div className="space-y-4">
              <form onSubmit={handleAddCategory} className="flex items-center gap-2">
                <Input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="输入新分类名称，例如：乐器、办公桌搭…"
                  className="flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  loading={busy}
                  disabled={!newCategory.trim()}
                >
                  <Plus className="size-3.5" /> 添加分类
                </Button>
              </form>

              <p className="text-xs text-muted">
                重命名或删除分类会同步更新关联的历史物品记录。
              </p>

              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {config.categories.map((cat) => {
                  const count = categoryUsage[cat] ?? 0;
                  const isEditing = editingCategory === cat;
                  const isDeleting = deletingCategory === cat;
                  const migrateOptions = config.categories
                    .filter((c) => c !== cat)
                    .map((c) => ({ value: c, label: `迁移至「${c}」` }));

                  return (
                    <li key={cat} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Input
                            autoFocus
                            value={renameCategoryVal}
                            onChange={(e) => setRenameCategoryVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleRenameCategory(cat);
                              } else if (e.key === "Escape") {
                                setEditingCategory(null);
                              }
                            }}
                            className="h-8 flex-1 text-sm"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="accent"
                            loading={busy}
                            onClick={() => void handleRenameCategory(cat)}
                          >
                            <Check className="size-3.5" /> 保存
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingCategory(null)}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">{cat}</span>
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                              {count} 件
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingCategory(null);
                                setEditingCategory(cat);
                                setRenameCategoryVal(cat);
                              }}
                              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                              aria-label={`编辑分类 ${cat}`}
                              title="重命名（同步历史物品）"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {config.categories.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory(null);
                                  const defaultTarget =
                                    (cat !== "其他" && config.categories.includes("其他")
                                      ? "其他"
                                      : config.categories.find((c) => c !== cat)) ?? "";
                                  setMigrateCategoryTo(defaultTarget);
                                  setDeletingCategory(isDeleting ? null : cat);
                                }}
                                className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-[var(--apple-red)]"
                                aria-label={`删除分类 ${cat}`}
                                title="删除分类"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}

                      {isDeleting ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 p-2.5 text-xs">
                          <span className="text-muted">
                            {count > 0 ? `将 ${count} 件物品迁移到：` : "确认删除该分类？"}
                          </span>
                          <div className="flex items-center gap-2">
                            {count > 0 ? (
                              <Select
                                value={migrateCategoryTo}
                                onChange={setMigrateCategoryTo}
                                size="sm"
                                className="w-[165px]"
                                options={migrateOptions}
                              />
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDeletingCategory(null)}
                            >
                              取消
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              loading={busy}
                              onClick={() => void handleDeleteCategory(cat)}
                            >
                              确认删除
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {unmanagedCategories.length > 0 ? (
                <UnmanagedSection
                  title="历史物品中的未收录分类："
                  items={unmanagedCategories.map((u) => ({ key: u.name, label: u.name, count: u.count }))}
                  busy={busy}
                  fallbackLabel={config.categories.includes("其他") ? "其他" : config.categories[0] ?? "其他"}
                  onAdopt={(key) =>
                    void runAction({ action: "addCategory", name: key }, `已收录分类「${key}」`)
                  }
                  onMerge={(key) =>
                    void runAction(
                      {
                        action: "renameCategory",
                        from: key,
                        to: config.categories.includes("其他") ? "其他" : (config.categories[0] ?? "其他"),
                      },
                      `已将「${key}」归并`,
                    )
                  }
                />
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleAddStatus}
                className="space-y-2.5 rounded-xl border border-line bg-surface-2/40 p-3.5"
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={newStatusLabel}
                    onChange={(e) => setNewStatusLabel(e.target.value)}
                    placeholder="输入新状态名称，例如：外借中、维修中、待出…"
                    className="flex-1"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="accent"
                    loading={busy}
                    disabled={!newStatusLabel.trim()}
                  >
                    <Plus className="size-3.5" /> 添加状态
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-muted">状态色：</span>
                    {ASSET_STATUS_TONE_KEYS.map((toneKey) => {
                      const meta = ASSET_STATUS_TONE_META[toneKey];
                      return (
                        <button
                          key={toneKey}
                          type="button"
                          onClick={() => setNewStatusTone(toneKey)}
                          title={meta.label}
                          aria-label={meta.label}
                          className={cn(
                            "size-4.5 rounded-full transition-transform",
                            meta.dotClass,
                            newStatusTone === toneKey &&
                              "scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface",
                          )}
                        />
                      );
                    })}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-soft">
                    <Switch checked={newStatusActive} onCheckedChange={setNewStatusActive} />
                    计入在役资产总值与综合日均
                  </label>
                </div>
              </form>

              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {config.statuses.map((st) => {
                  const count = statusUsage[st.value] ?? 0;
                  const toneMeta = ASSET_STATUS_TONE_META[st.tone] ?? ASSET_STATUS_TONE_META.gray;
                  const isEditing = editingStatusValue === st.value;
                  const isDeleting = deletingStatusValue === st.value;
                  const migrateOptions = config.statuses
                    .filter((s) => s.value !== st.value)
                    .map((s) => ({ value: s.value, label: `迁移至「${s.label}」` }));

                  return (
                    <li key={st.value} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <div className="flex items-center gap-2">
                            <Input
                              autoFocus
                              value={editStatusLabel}
                              onChange={(e) => setEditStatusLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleUpdateStatus(st.value);
                                } else if (e.key === "Escape") {
                                  setEditingStatusValue(null);
                                }
                              }}
                              className="h-8 flex-1 text-sm"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="accent"
                              loading={busy}
                              onClick={() => void handleUpdateStatus(st.value)}
                            >
                              <Check className="size-3.5" /> 保存
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingStatusValue(null)}
                            >
                              <X className="size-3.5" />
                            </Button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5">
                              {ASSET_STATUS_TONE_KEYS.map((toneKey) => {
                                const meta = ASSET_STATUS_TONE_META[toneKey];
                                return (
                                  <button
                                    key={toneKey}
                                    type="button"
                                    onClick={() => setEditStatusTone(toneKey)}
                                    title={meta.label}
                                    aria-label={meta.label}
                                    className={cn(
                                      "size-4 rounded-full transition-transform",
                                      meta.dotClass,
                                      editStatusTone === toneKey &&
                                        "scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface",
                                    )}
                                  />
                                );
                              })}
                            </div>
                            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-soft">
                              <Switch
                                checked={editStatusActive}
                                onCheckedChange={setEditStatusActive}
                              />
                              计入在役统计
                            </label>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
                                toneMeta.toneClass,
                              )}
                            >
                              {st.label}
                            </span>
                            <span className="text-[11px] text-muted">
                              {st.countsAsActive ? "计入在役" : "已离役"}
                            </span>
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                              {count} 件
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingStatusValue(null);
                                setEditingStatusValue(st.value);
                                setEditStatusLabel(st.label);
                                setEditStatusTone(st.tone);
                                setEditStatusActive(st.countsAsActive);
                              }}
                              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                              aria-label={`编辑状态 ${st.label}`}
                              title="编辑名称、颜色或统计口径"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {config.statuses.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStatusValue(null);
                                  const defaultTarget =
                                    config.statuses.find((s) => s.value !== st.value)?.value ?? "";
                                  setMigrateStatusTo(defaultTarget);
                                  setDeletingStatusValue(isDeleting ? null : st.value);
                                }}
                                className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-[var(--apple-red)]"
                                aria-label={`删除状态 ${st.label}`}
                                title="删除状态"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}

                      {isDeleting ? (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 p-2.5 text-xs">
                          <span className="text-muted">
                            {count > 0 ? `将关联的 ${count} 件物品迁移到：` : "确认删除该状态？"}
                          </span>
                          <div className="flex items-center gap-2">
                            {count > 0 ? (
                              <Select
                                value={migrateStatusTo}
                                onChange={setMigrateStatusTo}
                                size="sm"
                                className="w-[165px]"
                                options={migrateOptions}
                              />
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDeletingStatusValue(null)}
                            >
                              取消
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              loading={busy}
                              onClick={() => void handleDeleteStatus(st.value)}
                            >
                              确认删除
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {unmanagedStatuses.length > 0 ? (
                <UnmanagedSection
                  title="历史物品中的未收录状态："
                  items={unmanagedStatuses.map((u) => ({ key: u.value, label: u.value, count: u.count }))}
                  busy={busy}
                  fallbackLabel={config.statuses[0]?.label ?? "在役中"}
                  onAdopt={(key) =>
                    void runAction(
                      {
                        action: "updateStatus",
                        value: key,
                        label: key,
                        tone: "gray",
                        countsAsActive: false,
                      },
                      `已收录状态「${key}」`,
                    )
                  }
                  onMerge={(key) =>
                    void runAction(
                      {
                        action: "deleteStatus",
                        value: key,
                        migrateTo: config.statuses[0]?.value ?? "in_use",
                      },
                      `已将「${key}」归并`,
                    )
                  }
                />
              ) : null}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-xs text-muted">修改后立即生效并持久化至个人配置</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void runAction({ action: "resetDefaults" }, "已补全默认设置项")}
              className="h-8 text-xs"
            >
              <RotateCcw className="size-3.5" />
              补全默认项
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UnmanagedSection({
  title,
  items,
  busy,
  fallbackLabel,
  onAdopt,
  onMerge,
}: {
  title: string;
  items: Array<{ key: string; label: string; count: number }>;
  busy: boolean;
  fallbackLabel: string;
  onAdopt: (key: string) => void;
  onMerge: (key: string) => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-line-strong bg-surface-2/30 p-3">
      <p className="text-xs font-medium text-ink-soft">{title}</p>
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="text-ink">
              {item.label}
              <span className="ml-1.5 font-mono text-muted">({item.count} 件)</span>
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => onAdopt(item.key)}
                className="h-7 text-[11px]"
              >
                纳入列表
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => onMerge(item.key)}
                className="h-7 text-[11px] text-muted"
              >
                归并至 {fallbackLabel}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
