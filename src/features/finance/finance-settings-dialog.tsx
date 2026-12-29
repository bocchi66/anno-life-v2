"use client";

import { useState } from "react";
import { ArrowRightLeft, Check, Edit3, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { FinanceTxType } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { buildCategoryMappingKey, DEFAULT_ACCOUNT_NAME, FALLBACK_CATEGORY_BY_TYPE } from "@/lib/finance-config";
import type { FinanceConfigBundle } from "./types";

type SettingsTab = "accounts" | "categories" | "mappings";

const TX_TYPE_LABEL: Record<FinanceTxType, string> = {
  expense: "支出分类",
  income: "收入分类",
  transfer: "转账分类",
};

export function FinanceSettingsDialog({
  open,
  onOpenChange,
  bundle,
  onConfigUpdated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bundle: FinanceConfigBundle;
  onConfigUpdated: (next: FinanceConfigBundle) => void;
}) {
  const [tab, setTab] = useState<SettingsTab>("accounts");
  const [busy, setBusy] = useState(false);

  // Account tab states
  const [newAccount, setNewAccount] = useState("");
  const [editingAccount, setEditingAccount] = useState<string | null>(null);
  const [renameAccountVal, setRenameAccountVal] = useState("");
  const [deletingAccount, setDeletingAccount] = useState<string | null>(null);
  const [migrateAccountTo, setMigrateAccountTo] = useState("");

  // Category tab states
  const [catType, setCatType] = useState<FinanceTxType>("expense");
  const [newCategory, setNewCategory] = useState("");
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [renameCategoryVal, setRenameCategoryVal] = useState("");
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);
  const [migrateCategoryTo, setMigrateCategoryTo] = useState("");

  const { config, accountUsage, categoryUsage, unmanagedAccounts, unmanagedCategories } = bundle;

  async function runAction(payload: Record<string, unknown>, successMsg: string): Promise<boolean> {
    setBusy(true);
    try {
      const next = await apiFetch<FinanceConfigBundle>("/api/finance/config", {
        method: "PATCH",
        ...jsonBody(payload),
      });
      onConfigUpdated(next);
      toast.success(successMsg);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存设置失败");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    const name = newAccount.trim();
    if (!name) return;
    if (await runAction({ action: "addAccount", name }, `已添加账户「${name}」`)) {
      setNewAccount("");
    }
  }

  async function handleRenameAccount(from: string) {
    const to = renameAccountVal.trim();
    if (!to || to === from) {
      setEditingAccount(null);
      return;
    }
    if (await runAction({ action: "renameAccount", from, to }, `已更新账户为「${to}」`)) {
      setEditingAccount(null);
    }
  }

  async function handleConfirmDeleteAccount(name: string) {
    const target = migrateAccountTo || config.accounts.find((a) => a !== name) || DEFAULT_ACCOUNT_NAME;
    if (
      await runAction(
        { action: "deleteAccount", name, migrateTo: target },
        `已删除账户「${name}」并完成迁移`,
      )
    ) {
      setDeletingAccount(null);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    if (
      await runAction(
        { action: "addCategory", txType: catType, name },
        `已添加分类「${name}」`,
      )
    ) {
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
        { action: "renameCategory", txType: catType, from, to },
        `已更新分类为「${to}」`,
      )
    ) {
      setEditingCategory(null);
    }
  }

  async function handleConfirmDeleteCategory(name: string) {
    const fallback = FALLBACK_CATEGORY_BY_TYPE[catType];
    const target =
      migrateCategoryTo ||
      (fallback !== name && config.categories[catType].includes(fallback)
        ? fallback
        : config.categories[catType].find((c) => c !== name)) ||
      fallback;
    if (
      await runAction(
        { action: "deleteCategory", txType: catType, name, migrateTo: target },
        `已删除分类「${name}」并完成迁移`,
      )
    ) {
      setDeletingCategory(null);
    }
  }

  const currentCats = config.categories[catType];
  const currentCatUsage = categoryUsage[catType];
  const currentUnmanagedCats = unmanagedCategories[catType];
  const accountMappingEntries = Object.entries(config.accountMappings);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          setEditingAccount(null);
          setDeletingAccount(null);
          setEditingCategory(null);
          setDeletingCategory(null);
        }
      }}
    >
      <DialogContent title="财务自定义设置" className="max-w-2xl">
        <div className="space-y-4">
          <Tabs
            variant="segmented"
            size="sm"
            value={tab}
            onValueChange={(v) => setTab(v as SettingsTab)}
          >
            <TabsList>
              <TabsTrigger value="accounts">账户管理 ({config.accounts.length})</TabsTrigger>
              <TabsTrigger value="categories">分类管理</TabsTrigger>
              <TabsTrigger value="mappings">
                导入映射 ({config.categoryMappings.length + accountMappingEntries.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === "accounts" ? (
            <div className="space-y-4">
              <form onSubmit={handleAddAccount} className="flex items-center gap-2">
                <Input
                  value={newAccount}
                  onChange={(e) => setNewAccount(e.target.value)}
                  placeholder="输入新账户名，例如：招商银行卡、信用卡…"
                  className="flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  loading={busy}
                  disabled={!newAccount.trim()}
                >
                  <Plus className="size-3.5" /> 添加账户
                </Button>
              </form>

              <p className="text-xs text-muted">
                重命名账户会同步更新全部历史账单；删除账户时可选择将关联账单迁移到指定目标账户。
              </p>

              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {config.accounts.map((acc) => {
                  const count = accountUsage[acc] ?? 0;
                  const isEditing = editingAccount === acc;
                  const isDeleting = deletingAccount === acc;
                  const migrateOptions = config.accounts
                    .filter((a) => a !== acc)
                    .map((a) => ({ value: a, label: `迁移至「${a}」` }));

                  return (
                    <li key={acc} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Input
                            autoFocus
                            value={renameAccountVal}
                            onChange={(e) => setRenameAccountVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleRenameAccount(acc);
                              } else if (e.key === "Escape") {
                                setEditingAccount(null);
                              }
                            }}
                            className="h-8 flex-1 text-sm"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="accent"
                            loading={busy}
                            onClick={() => void handleRenameAccount(acc)}
                          >
                            <Check className="size-3.5" /> 保存
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingAccount(null)}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">{acc}</span>
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                              {count} 笔
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingAccount(null);
                                setEditingAccount(acc);
                                setRenameAccountVal(acc);
                              }}
                              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                              aria-label={`编辑账户 ${acc}`}
                              title="重命名（同步历史账单）"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {config.accounts.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAccount(null);
                                  const defaultTarget =
                                    (acc !== DEFAULT_ACCOUNT_NAME &&
                                    config.accounts.includes(DEFAULT_ACCOUNT_NAME)
                                      ? DEFAULT_ACCOUNT_NAME
                                      : config.accounts.find((a) => a !== acc)) ?? "";
                                  setMigrateAccountTo(defaultTarget);
                                  setDeletingAccount(isDeleting ? null : acc);
                                }}
                                className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-[var(--apple-red)]"
                                aria-label={`删除账户 ${acc}`}
                                title="删除账户"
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
                            {count > 0 ? `将关联的 ${count} 笔账单迁移到：` : "确认删除该账户？"}
                          </span>
                          <div className="flex items-center gap-2">
                            {count > 0 ? (
                              <Select
                                value={migrateAccountTo}
                                onChange={setMigrateAccountTo}
                                size="sm"
                                className="w-[155px]"
                                options={migrateOptions}
                              />
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDeletingAccount(null)}
                            >
                              取消
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              loading={busy}
                              onClick={() => void handleConfirmDeleteAccount(acc)}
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

              {unmanagedAccounts.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-dashed border-line-strong bg-surface-2/30 p-3">
                  <p className="text-xs font-medium text-ink-soft">
                    历史账单中发现尚未加入预设列表的账户（可一键收录或重命名合并）：
                  </p>
                  <ul className="space-y-1.5">
                    {unmanagedAccounts.map((item) => (
                      <li
                        key={item.name}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-ink">
                          {item.name}
                          <span className="ml-1.5 font-mono text-muted">({item.count} 笔)</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                { action: "addAccount", name: item.name },
                                `已收录账户「${item.name}」`,
                              )
                            }
                            className="h-7 text-[11px]"
                          >
                            纳入列表
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                {
                                  action: "renameAccount",
                                  from: item.name,
                                  to: config.accounts[0] ?? DEFAULT_ACCOUNT_NAME,
                                },
                                `已将「${item.name}」合并至「${config.accounts[0] ?? DEFAULT_ACCOUNT_NAME}」`,
                              )
                            }
                            className="h-7 text-[11px] text-muted"
                          >
                            合并到 {config.accounts[0] ?? DEFAULT_ACCOUNT_NAME}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : tab === "categories" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-line bg-surface-2/40 p-1">
                  {(["expense", "income", "transfer"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setCatType(t);
                        setEditingCategory(null);
                        setDeletingCategory(null);
                      }}
                      className={
                        catType === t
                          ? "rounded-lg bg-surface px-3 py-1 text-xs font-medium text-ink shadow-xs"
                          : "rounded-lg px-3 py-1 text-xs text-muted hover:text-ink"
                      }
                    >
                      {TX_TYPE_LABEL[t]} ({config.categories[t].length})
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleAddCategory} className="flex items-center gap-2">
                <Input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder={`新增${TX_TYPE_LABEL[catType]}名称…`}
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
                重命名或删除分类会同步迁移关联的历史流水{catType === "expense" ? "及月度预算" : ""}。
              </p>

              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {currentCats.map((cat) => {
                  const count = currentCatUsage[cat] ?? 0;
                  const isEditing = editingCategory === cat;
                  const isDeleting = deletingCategory === cat;
                  const migrateOptions = currentCats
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
                              {count} 笔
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
                              title="重命名（同步历史账单）"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {currentCats.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory(null);
                                  const fb = FALLBACK_CATEGORY_BY_TYPE[catType];
                                  const defaultTarget =
                                    (fb !== cat && currentCats.includes(fb)
                                      ? fb
                                      : currentCats.find((c) => c !== cat)) ?? "";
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
                            {count > 0 ? `将 ${count} 笔账单迁移到：` : "确认删除该分类？"}
                          </span>
                          <div className="flex items-center gap-2">
                            {count > 0 ? (
                              <Select
                                value={migrateCategoryTo}
                                onChange={setMigrateCategoryTo}
                                size="sm"
                                className="w-[155px]"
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
                              onClick={() => void handleConfirmDeleteCategory(cat)}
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

              {currentUnmanagedCats.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-dashed border-line-strong bg-surface-2/30 p-3">
                  <p className="text-xs font-medium text-ink-soft">
                    历史账单中的未收录{TX_TYPE_LABEL[catType]}：
                  </p>
                  <ul className="space-y-1.5">
                    {currentUnmanagedCats.map((item) => {
                      const fb = FALLBACK_CATEGORY_BY_TYPE[catType];
                      return (
                        <li
                          key={item.name}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-ink">
                            {item.name}
                            <span className="ml-1.5 font-mono text-muted">({item.count} 笔)</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  { action: "addCategory", txType: catType, name: item.name },
                                  `已收录分类「${item.name}」`,
                                )
                              }
                              className="h-7 text-[11px]"
                            >
                              纳入列表
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  {
                                    action: "renameCategory",
                                    txType: catType,
                                    from: item.name,
                                    to: fb,
                                  },
                                  `已将「${item.name}」归入「${fb}」`,
                                )
                              }
                              className="h-7 text-[11px] text-muted"
                            >
                              归入 {fb}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted">
                导入外部账单时记住的分类与账户映射规则会保存在这里，下次导入同字段自动套用。
              </p>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-ink-soft">
                  外部分类映射规则 ({config.categoryMappings.length})
                </h3>
                {config.categoryMappings.length > 0 ? (
                  <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                    {config.categoryMappings.map((rule) => (
                      <li
                        key={buildCategoryMappingKey(rule.txType, rule.rawCategory)}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
                            {TX_TYPE_LABEL[rule.txType]}
                          </span>
                          <span className="truncate font-medium text-ink">{rule.rawCategory}</span>
                          <ArrowRightLeft className="size-3 shrink-0 text-muted" />
                          <span className="truncate font-medium text-[var(--accent)]">
                            {rule.targetCategory}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              {
                                action: "deleteMappingRule",
                                kind: "category",
                                rawKey: rule.rawCategory,
                                txType: rule.txType,
                              },
                              "已删除分类映射规则",
                            )
                          }
                          className="text-muted hover:text-[var(--apple-red)]"
                          aria-label={`删除规则 ${rule.rawCategory}`}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-line py-4 text-center text-xs text-muted">
                    暂无记住的分类映射规则
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-ink-soft">
                  外部账户映射规则 ({accountMappingEntries.length})
                </h3>
                {accountMappingEntries.length > 0 ? (
                  <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                    {accountMappingEntries.map(([rawAcc, targetAcc]) => (
                      <li
                        key={rawAcc}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-medium text-ink">{rawAcc}</span>
                          <ArrowRightLeft className="size-3 shrink-0 text-muted" />
                          <span className="truncate font-medium text-[var(--accent)]">
                            {targetAcc}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              {
                                action: "deleteMappingRule",
                                kind: "account",
                                rawKey: rawAcc,
                              },
                              "已删除账户映射规则",
                            )
                          }
                          className="text-muted hover:text-[var(--apple-red)]"
                          aria-label={`删除规则 ${rawAcc}`}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-line py-4 text-center text-xs text-muted">
                    暂无记住的账户映射规则
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
