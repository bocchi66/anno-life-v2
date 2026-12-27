"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  Loader2,
  PiggyBank,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { FinanceTxType } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_PRESETS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  TRANSFER_CATEGORIES,
  TX_TYPE_META,
  formatYuan,
  shiftMonthKey,
  type FinanceBudgetItem,
  type FinanceSummaryData,
  type FinanceTransactionItem,
} from "./types";

interface CsvPreviewResponse {
  source: "wechat_csv" | "alipay_csv";
  totalParsed: number;
  skippedCount: number;
  preview: Array<{
    txType: FinanceTxType;
    amountCents: number;
    category: string;
    accountName: string;
    counterparty: string | null;
    note: string | null;
    occurredOn: string;
  }>;
}

export function FinanceWorkspace({
  initialMonth,
  todayYmd,
  initialTransactions,
  initialSummary,
  initialBudgets,
}: {
  initialMonth: string;
  todayYmd: string;
  initialTransactions: FinanceTransactionItem[];
  initialSummary: FinanceSummaryData;
  initialBudgets: FinanceBudgetItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [month, setMonth] = useState(initialMonth);
  const [transactions, setTransactions] = useState<FinanceTransactionItem[]>(initialTransactions);
  const [summary, setSummary] = useState<FinanceSummaryData>(initialSummary);
  const [budgets, setBudgets] = useState<FinanceBudgetItem[]>(initialBudgets);
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [typeFilter, setTypeFilter] = useState<"all" | FinanceTxType>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [query, setQuery] = useState("");

  // Create / Edit transaction dialog
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransactionItem | null>(null);
  const [txType, setTxType] = useState<FinanceTxType>("expense");
  const [amountYuan, setAmountYuan] = useState("");
  const [category, setCategory] = useState("餐饮");
  const [accountName, setAccountName] = useState("默认账户");
  const [occurredOn, setOccurredOn] = useState(todayYmd);
  const [counterparty, setCounterparty] = useState("");
  const [note, setNote] = useState("");
  const [savingTx, setSavingTx] = useState(false);

  const [deletingTx, setDeletingTx] = useState<FinanceTransactionItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Budget dialog
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState("__all__");
  const [budgetYuan, setBudgetYuan] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  // CSV Import dialog
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResponse | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentMonthKey = todayYmd.slice(0, 7);

  async function loadMonth(targetMonth: string, updateUrl = true) {
    setLoadingMonth(true);
    setMonth(targetMonth);
    if (updateUrl) {
      router.replace(`${pathname}?month=${targetMonth}`, { scroll: false });
    }
    try {
      const [txList, nextSummary, nextBudgets] = await Promise.all([
        apiFetch<FinanceTransactionItem[]>(`/api/finance/transactions?month=${targetMonth}`),
        apiFetch<FinanceSummaryData>(`/api/finance/summary?month=${targetMonth}`),
        apiFetch<FinanceBudgetItem[]>(`/api/finance/budgets?month=${targetMonth}`),
      ]);
      setTransactions(txList);
      setSummary(nextSummary);
      setBudgets(nextBudgets);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载月份账单失败");
    } finally {
      setLoadingMonth(false);
    }
  }

  const allCategoriesInMonth = useMemo(() => {
    const set = new Set<string>(EXPENSE_CATEGORIES);
    for (const tx of transactions) set.add(tx.category);
    return [...set];
  }, [transactions]);

  const visibleTransactions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.txType !== typeFilter) return false;
      if (categoryFilter && tx.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tx.category.toLowerCase().includes(q) ||
        tx.accountName.toLowerCase().includes(q) ||
        (tx.counterparty?.toLowerCase().includes(q) ?? false) ||
        (tx.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [categoryFilter, query, transactions, typeFilter]);

  const maxTrendCents = useMemo(
    () =>
      summary.monthlyTrend.reduce(
        (max, item) => Math.max(max, item.incomeCents, item.expenseCents),
        100,
      ),
    [summary.monthlyTrend],
  );

  function openNewTx() {
    setEditingTx(null);
    setTxType("expense");
    setAmountYuan("");
    setCategory("餐饮");
    setAccountName("默认账户");
    setOccurredOn(month === currentMonthKey ? todayYmd : `${month}-01`);
    setCounterparty("");
    setNote("");
    setTxDialogOpen(true);
  }

  function openEditTx(tx: FinanceTransactionItem) {
    setEditingTx(tx);
    setTxType(tx.txType);
    setAmountYuan((tx.amountCents / 100).toFixed(2));
    setCategory(tx.category);
    setAccountName(tx.accountName);
    setOccurredOn(tx.occurredOn);
    setCounterparty(tx.counterparty ?? "");
    setNote(tx.note ?? "");
    setTxDialogOpen(true);
  }

  async function submitTx(event: React.FormEvent) {
    event.preventDefault();
    const parsed = Number(amountYuan);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error("请输入大于 0 的有效金额");
      return;
    }
    const amountCents = Math.round(parsed * 100);
    setSavingTx(true);
    try {
      const payload = {
        txType,
        amountCents,
        category: category.trim() || "其他",
        accountName: accountName.trim() || "默认账户",
        occurredOn,
        counterparty: counterparty.trim() || null,
        note: note.trim() || null,
      };
      if (editingTx) {
        await apiFetch(`/api/finance/transactions/${editingTx.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        toast.success("账单已更新");
      } else {
        await apiFetch("/api/finance/transactions", {
          method: "POST",
          ...jsonBody(payload),
        });
        toast.success("已记一笔");
      }
      setTxDialogOpen(false);
      await loadMonth(occurredOn.slice(0, 7));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSavingTx(false);
    }
  }

  async function confirmDeleteTx() {
    if (!deletingTx) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/finance/transactions/${deletingTx.id}`, { method: "DELETE" });
      setDeletingTx(null);
      toast.success("记录已删除");
      await loadMonth(month, false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function submitBudget(event: React.FormEvent) {
    event.preventDefault();
    const parsed = Number(budgetYuan || "0");
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error("请输入有效的预算金额");
      return;
    }
    setSavingBudget(true);
    try {
      await apiFetch("/api/finance/budgets", {
        method: "PUT",
        ...jsonBody({
          periodKey: month,
          category: budgetCategory,
          limitCents: Math.round(parsed * 100),
        }),
      });
      toast.success(parsed === 0 ? "已清除预算" : "预算已更新");
      setBudgetYuan("");
      await loadMonth(month, false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存预算失败");
    } finally {
      setSavingBudget(false);
    }
  }

  async function handleSelectCsv(file: File) {
    setCsvFile(file);
    setCsvPreview(null);
    setPreviewBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("dryRun", "1");
      const preview = await apiFetch<CsvPreviewResponse>("/api/finance/import/csv", {
        method: "POST",
        body: form,
      });
      setCsvPreview(preview);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "CSV 解析失败");
      setCsvFile(null);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function confirmImportCsv() {
    if (!csvFile) return;
    setImportBusy(true);
    try {
      const form = new FormData();
      form.append("file", csvFile);
      const res = await apiFetch<{
        source: string;
        imported: number;
        duplicates: number;
        skipped: number;
      }>("/api/finance/import/csv", { method: "POST", body: form });
      toast.success(
        `导入完成：新增 ${res.imported} 条，去重 ${res.duplicates} 条，跳过 ${res.skipped} 条`,
      );
      setCsvDialogOpen(false);
      setCsvFile(null);
      setCsvPreview(null);
      await loadMonth(month, false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败");
    } finally {
      setImportBusy(false);
    }
  }

  const categoryPresets =
    txType === "income"
      ? INCOME_CATEGORIES
      : txType === "transfer"
        ? TRANSFER_CATEGORIES
        : EXPENSE_CATEGORIES;

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">LIFE · FINANCE</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">财务账户</h1>
          <p className="mt-2 text-sm text-muted">
            记录收支流水、监控分类预算，并支持微信支付 / 支付宝账单 CSV 自动识别去重导入。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-1.5 py-1">
            <button
              type="button"
              onClick={() => void loadMonth(shiftMonthKey(month, -1))}
              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
              aria-label="上一月"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="px-2 font-mono text-sm font-medium tabular-nums text-ink">
              {loadingMonth ? "加载中…" : month}
            </span>
            <button
              type="button"
              onClick={() => void loadMonth(shiftMonthKey(month, 1))}
              className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
              aria-label="下一月"
            >
              <ChevronRight className="size-4" />
            </button>
            {month !== currentMonthKey ? (
              <button
                type="button"
                onClick={() => void loadMonth(currentMonthKey)}
                className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-ink-soft hover:text-ink"
              >
                本月
              </button>
            ) : null}
          </div>

          <Button size="sm" variant="outline" onClick={() => setCsvDialogOpen(true)}>
            <Upload className="size-3.5" />
            导入 CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => setBudgetDialogOpen(true)}>
            <PiggyBank className="size-3.5" />
            月度预算
          </Button>
          <Button size="sm" variant="accent" onClick={openNewTx}>
            <Plus className="size-3.5" />
            记一笔
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard
          label="本月支出"
          value={formatYuan(summary.monthExpenseCents)}
          sub={
            summary.totalBudgetCents
              ? `总预算 ${formatYuan(summary.totalBudgetCents)}`
              : "未设置总预算"
          }
          accent="var(--apple-red)"
        />
        <SummaryCard
          label="本月收入"
          value={formatYuan(summary.monthIncomeCents)}
          sub={`${month} 累计`}
          accent="var(--apple-green)"
        />
        <SummaryCard
          label="本月结余"
          value={formatYuan(summary.monthNetCents, true)}
          sub={summary.monthNetCents >= 0 ? "现金流为正" : "本月超支"}
          accent="var(--apple-blue)"
        />
        <SummaryCard
          label={`${summary.year} 年度净结余`}
          value={formatYuan(summary.yearNetCents, true)}
          sub={`支出 ${formatYuan(summary.yearExpenseCents)}`}
          accent="var(--apple-orange)"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* Annual 12-month trend */}
        <section className="surface-card p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <p className="eyebrow">{summary.year} CASH FLOW</p>
              <h2 className="mt-1 text-base font-semibold tracking-tight">年度月度收支趋势</h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--apple-green)]" /> 收入
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--apple-red)]" /> 支出
              </span>
            </div>
          </div>

          <div className="mt-5 grid h-44 grid-cols-12 items-end gap-2">
            {summary.monthlyTrend.map((item) => {
              const incH = Math.round((item.incomeCents / maxTrendCents) * 100);
              const expH = Math.round((item.expenseCents / maxTrendCents) * 100);
              const isCurrent = item.month === month;
              return (
                <button
                  key={item.month}
                  type="button"
                  onClick={() => void loadMonth(item.month)}
                  title={`${item.month}\n收入：${formatYuan(item.incomeCents)}\n支出：${formatYuan(item.expenseCents)}`}
                  className={cn(
                    "group flex h-full flex-col items-center justify-end gap-1.5 rounded-lg p-1 transition-colors",
                    isCurrent ? "bg-surface-2/80" : "hover:bg-surface-2/40",
                  )}
                >
                  <div className="flex w-full flex-1 items-end justify-center gap-1">
                    <div
                      className="w-2 rounded-t bg-[var(--apple-green)]/80 transition-all"
                      style={{ height: `${Math.max(item.incomeCents > 0 ? 6 : 2, incH)}%` }}
                    />
                    <div
                      className="w-2 rounded-t bg-[var(--apple-red)]/80 transition-all"
                      style={{ height: `${Math.max(item.expenseCents > 0 ? 6 : 2, expH)}%` }}
                    />
                  </div>
                  <span
                    className={cn(
                      "font-mono text-[11px]",
                      isCurrent ? "font-semibold text-[var(--accent)]" : "text-muted",
                    )}
                  >
                    {Number(item.month.slice(5))}月
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Category breakdown + budgets */}
        <section className="surface-card p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <p className="eyebrow">CATEGORY & BUDGET</p>
              <h2 className="mt-1 text-base font-semibold tracking-tight">分类支出与预算</h2>
            </div>
            <button
              type="button"
              onClick={() => setBudgetDialogOpen(true)}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              配置预算
            </button>
          </div>

          {summary.totalBudgetCents ? (
            <div className="mt-3 rounded-xl border border-line bg-surface-2/40 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">本月总预算执行</span>
                <span
                  className={cn(
                    "font-mono tabular-nums",
                    summary.monthExpenseCents > summary.totalBudgetCents
                      ? "font-semibold text-[var(--apple-red)]"
                      : "text-muted",
                  )}
                >
                  {formatYuan(summary.monthExpenseCents)} / {formatYuan(summary.totalBudgetCents)}
                </span>
              </div>
              <Progress
                value={summary.monthExpenseCents}
                max={summary.totalBudgetCents}
                className="mt-2"
              />
            </div>
          ) : null}

          {summary.expenseByCategory.length > 0 ? (
            <ul className="mt-3 space-y-2.5">
              {summary.expenseByCategory.slice(0, 6).map((row) => {
                const over = row.budgetCents !== null && row.amountCents > row.budgetCents;
                const maxVal = row.budgetCents ?? Math.max(summary.monthExpenseCents, 1);
                return (
                  <li key={row.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">{row.category}</span>
                      <span className={cn("font-mono tabular-nums", over ? "text-[var(--apple-red)]" : "text-muted")}>
                        {formatYuan(row.amountCents)}
                        {row.budgetCents !== null
                          ? ` / ${formatYuan(row.budgetCents)}`
                          : ` (${row.pct}%)`}
                      </span>
                    </div>
                    <Progress value={row.amountCents} max={maxVal} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-10 text-center text-xs text-muted">本月暂无支出记录</p>
          )}
        </section>
      </div>

      {/* Transactions table / list */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            variant="segmented"
            size="sm"
            value={typeFilter}
            onValueChange={(v) => setTypeFilter(v as "all" | FinanceTxType)}
          >
            <TabsList>
              <TabsTrigger value="all">全部</TabsTrigger>
              <TabsTrigger value="expense">支出</TabsTrigger>
              <TabsTrigger value="income">收入</TabsTrigger>
              <TabsTrigger value="transfer">转账</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1 sm:w-48">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索商户、备注…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select
              value={categoryFilter}
              onChange={setCategoryFilter}
              size="sm"
              className="w-[132px]"
              aria-label="按分类筛选"
              options={[
                { value: "", label: "全部分类" },
                ...allCategoriesInMonth.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        {visibleTransactions.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="size-8" />}
            title="当前筛选下暂无流水"
            description="可点击右上角「记一笔」手工录入，或导入微信/支付宝账单 CSV。"
          />
        ) : (
          <div className="surface-card divide-y divide-line overflow-hidden">
            {visibleTransactions.map((tx) => {
              const meta = TX_TYPE_META[tx.txType];
              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-2/40"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="w-20 shrink-0 font-mono text-xs tabular-nums text-muted">
                      {tx.occurredOn}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        meta.toneClass,
                      )}
                    >
                      {tx.category}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {tx.counterparty || tx.note || tx.category}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {tx.accountName}
                        {tx.note && tx.counterparty ? ` · ${tx.note}` : ""}
                        {tx.source === "wechat_csv"
                          ? " · 微信导入"
                          : tx.source === "alipay_csv"
                            ? " · 支付宝导入"
                            : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "font-mono text-sm font-semibold tabular-nums",
                        tx.txType === "expense"
                          ? "text-[var(--apple-red)]"
                          : tx.txType === "income"
                            ? "text-[var(--primitive-success)]"
                            : "text-muted",
                      )}
                    >
                      {meta.sign}
                      {formatYuan(tx.amountCents)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditTx(tx)}
                      className="text-muted transition-colors hover:text-ink"
                      aria-label="编辑账单"
                    >
                      <Edit3 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTx(tx)}
                      className="text-muted transition-colors hover:text-[var(--apple-red)]"
                      aria-label="删除账单"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Transaction Modal */}
      <Dialog open={txDialogOpen} onOpenChange={setTxDialogOpen}>
        <DialogContent title={editingTx ? "编辑账单记录" : "记一笔"}>
          <form onSubmit={submitTx} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(["expense", "income", "transfer"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    setCategory(
                      t === "income" ? "工资奖金" : t === "transfer" ? "转账理财" : "餐饮",
                    );
                  }}
                  className={cn(
                    "rounded-xl border py-2 text-xs font-medium transition-colors",
                    txType === t
                      ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                      : "border-line bg-surface-2/50 text-muted hover:text-ink",
                  )}
                >
                  {TX_TYPE_META[t].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>金额（元）</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoFocus
                  value={amountYuan}
                  onChange={(e) => setAmountYuan(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>日期</Label>
                <Input
                  type="date"
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>分类</Label>
              <Input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {categoryPresets.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] transition-colors",
                      category === c
                        ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                        : "border-line bg-surface-2/50 text-muted hover:text-ink",
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>账户</Label>
                <Select
                  value={ACCOUNT_PRESETS.includes(accountName as (typeof ACCOUNT_PRESETS)[number]) ? accountName : "默认账户"}
                  onChange={setAccountName}
                  size="sm"
                  options={ACCOUNT_PRESETS.map((a) => ({ value: a, label: a }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>交易对方 / 商户</Label>
                <Input
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="可选"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>备注</Label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="补充说明…"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTxDialogOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" size="sm" variant="accent" loading={savingTx}>
                保存
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Budget Modal */}
      <Dialog open={budgetDialogOpen} onOpenChange={setBudgetDialogOpen}>
        <DialogContent title={`设置 ${month} 月度预算`}>
          <div className="space-y-4">
            <form onSubmit={submitBudget} className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>预算范围</Label>
                  <Select
                    value={budgetCategory}
                    onChange={setBudgetCategory}
                    size="sm"
                    options={[
                      { value: "__all__", label: "本月总预算" },
                      ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>限额（元，填 0 删除）</Label>
                  <Input
                    type="number"
                    step="1"
                    min="0"
                    value={budgetYuan}
                    onChange={(e) => setBudgetYuan(e.target.value)}
                    placeholder="例如：3000"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="accent" loading={savingBudget}>
                  保存预算
                </Button>
              </div>
            </form>

            {budgets.length > 0 ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {budgets.map((b) => (
                  <li key={b.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                    <span>{b.category === "__all__" ? "本月总预算" : b.category}</span>
                    <span className="font-mono font-medium tabular-nums">
                      {formatYuan(b.limitCents)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-center text-xs text-muted">本月尚未设置预算</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* CSV Import Modal */}
      <Dialog open={csvDialogOpen} onOpenChange={setCsvDialogOpen}>
        <DialogContent title="导入微信支付 / 支付宝账单 CSV">
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-muted">
              支持微信支付（UTF-8）与支付宝（GB18030/UTF-8）导出的原始账单 CSV。系统会自动跳过表头说明、过滤退款/关闭订单，并基于交易指纹自动去重。
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleSelectCsv(file);
              }}
            />

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={previewBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              {previewBusy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {csvFile ? `已选：${csvFile.name}` : "选择 CSV 文件并预览"}
            </Button>

            {csvPreview ? (
              <div className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink">
                    识别平台：{csvPreview.source === "wechat_csv" ? "微信支付账单" : "支付宝账单"}
                  </span>
                  <span className="font-mono text-muted">
                    有效 {csvPreview.totalParsed} 条 · 跳过 {csvPreview.skippedCount} 条
                  </span>
                </div>
                <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
                  {csvPreview.preview.map((row, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {row.counterparty || row.note || row.category}
                        </p>
                        <p className="font-mono text-[11px] text-muted">
                          {row.occurredOn} · {row.category}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-medium tabular-nums">
                        {TX_TYPE_META[row.txType].sign}
                        {formatYuan(row.amountCents)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCsvFile(null);
                      setCsvPreview(null);
                    }}
                  >
                    重选
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    loading={importBusy}
                    onClick={() => void confirmImportCsv()}
                  >
                    确认导入 {csvPreview.totalParsed} 条
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingTx)}
        onOpenChange={(open) => {
          if (!open) setDeletingTx(null);
        }}
        onConfirm={() => void confirmDeleteTx()}
        loading={deleteBusy}
        title="删除这条账单记录？"
        description="删除后无法恢复，并会重新计算本月统计与预算进度。"
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="surface-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">{label}</span>
        <span className="size-2 rounded-full" style={{ backgroundColor: accent }} />
      </div>
      <p className="display mt-2 text-2xl leading-none tabular-nums">{value}</p>
      <p className="mt-1.5 font-mono text-[11px] text-muted">{sub}</p>
    </div>
  );
}
