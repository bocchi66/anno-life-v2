"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  FileSpreadsheet,
  PiggyBank,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { FinanceTxType } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { DEFAULT_ACCOUNT_NAME, FALLBACK_CATEGORY_BY_TYPE } from "@/lib/finance-config";
import { cn } from "@/lib/utils";
import { FinanceImportDialog, type FinanceImportResult } from "./finance-import-dialog";
import { FinanceSettingsDialog } from "./finance-settings-dialog";
import {
  TX_TYPE_META,
  computeRangeForPreset,
  formatYuan,
  shiftMonthKey,
  type FinanceBudgetItem,
  type FinanceConfigBundle,
  type FinanceRangePreset,
  type FinanceSummaryData,
  type FinanceTransactionItem,
} from "./types";
import type { FinanceTrendPoint } from "@/lib/finance";

const RANGE_PRESET_TABS: ReadonlyArray<{ key: FinanceRangePreset; label: string }> = [
  { key: "month", label: "本月" },
  { key: "last_month", label: "上月" },
  { key: "last_30d", label: "近30天" },
  { key: "quarter", label: "本季" },
  { key: "year", label: "今年" },
  { key: "all", label: "全部" },
  { key: "custom", label: "自定义" },
];

function inferInitialPreset(
  initialRangeMode: "month" | "custom" | "all",
  initialMonth: string,
  todayYmd: string,
): FinanceRangePreset {
  if (initialRangeMode === "all") return "all";
  if (initialRangeMode === "custom") return "custom";
  const currentMonth = todayYmd.slice(0, 7);
  if (initialMonth === currentMonth) return "month";
  if (initialMonth === shiftMonthKey(currentMonth, -1)) return "last_month";
  return "month";
}

function formatSourceTag(source: string): string {
  switch (source) {
    case "wechat_csv":
      return " · 微信 CSV 导入";
    case "wechat_xlsx":
      return " · 微信 XLSX 导入";
    case "alipay_csv":
      return " · 支付宝 CSV 导入";
    case "alipay_xlsx":
      return " · 支付宝 XLSX 导入";
    default:
      return "";
  }
}

export function FinanceWorkspace({
  initialMonth,
  initialRangeMode = "month",
  initialStartDate = "",
  initialEndDate = "",
  todayYmd,
  initialTransactions,
  initialSummary,
  initialBudgets,
  initialConfigBundle,
}: {
  initialMonth: string;
  initialRangeMode?: "month" | "custom" | "all";
  initialStartDate?: string;
  initialEndDate?: string;
  todayYmd: string;
  initialTransactions: FinanceTransactionItem[];
  initialSummary: FinanceSummaryData;
  initialBudgets: FinanceBudgetItem[];
  initialConfigBundle: FinanceConfigBundle;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { openContextMenu } = useContextMenu();
  const currentMonthKey = todayYmd.slice(0, 7);

  const [rangeMode, setRangeMode] = useState<"month" | "custom" | "all">(initialRangeMode);
  const [activePreset, setActivePreset] = useState<FinanceRangePreset>(() =>
    inferInitialPreset(initialRangeMode, initialMonth, todayYmd),
  );
  const [month, setMonth] = useState(initialMonth);
  const [startDate, setStartDate] = useState(initialStartDate || `${initialMonth}-01`);
  const [endDate, setEndDate] = useState(endDateFallback(initialEndDate, todayYmd));

  const [transactions, setTransactions] = useState<FinanceTransactionItem[]>(initialTransactions);
  const [summary, setSummary] = useState<FinanceSummaryData>(initialSummary);
  const [budgets, setBudgets] = useState<FinanceBudgetItem[]>(initialBudgets);
  const [configBundle, setConfigBundle] = useState<FinanceConfigBundle>(initialConfigBundle);
  const [loadingRange, setLoadingRange] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [hoveredTrendPoint, setHoveredTrendPoint] = useState<FinanceTrendPoint | null>(null);

  const [typeFilter, setTypeFilter] = useState<"all" | FinanceTxType>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [query, setQuery] = useState("");

  // Create / Edit transaction dialog
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransactionItem | null>(null);
  const [txType, setTxType] = useState<FinanceTxType>("expense");
  const [amountYuan, setAmountYuan] = useState("");
  const [category, setCategory] = useState("餐饮");
  const [accountName, setAccountName] = useState(
    initialConfigBundle.config.accounts[0] ?? DEFAULT_ACCOUNT_NAME,
  );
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

  // Import & Custom Settings dialogs
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);

  const config = configBundle.config;

  async function refreshConfigBundle() {
    try {
      const next = await apiFetch<FinanceConfigBundle>("/api/finance/config");
      setConfigBundle(next);
    } catch {
      // ignore silent refresh failure
    }
  }

  async function loadMonth(targetMonth: string, updateUrl = true, presetOverride?: FinanceRangePreset) {
    setLoadingRange(true);
    setHoveredTrendPoint(null);
    setRangeMode("month");
    setMonth(targetMonth);
    setActivePreset(
      presetOverride ??
        (targetMonth === currentMonthKey
          ? "month"
          : targetMonth === shiftMonthKey(currentMonthKey, -1)
            ? "last_month"
            : "month"),
    );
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
      setLoadingRange(false);
    }
  }

  async function loadCustomRange(
    rawStart: string,
    rawEnd: string,
    preset: FinanceRangePreset = "custom",
    updateUrl = true,
  ) {
    let s = rawStart;
    let e = rawEnd;
    if (!s || !e) return;
    if (s > e) [s, e] = [e, s];

    setLoadingRange(true);
    setHoveredTrendPoint(null);
    setRangeMode("custom");
    setActivePreset(preset);
    setStartDate(s);
    setEndDate(e);
    if (updateUrl) {
      router.replace(`${pathname}?startDate=${s}&endDate=${e}`, { scroll: false });
    }
    try {
      const [txList, nextSummary] = await Promise.all([
        apiFetch<FinanceTransactionItem[]>(
          `/api/finance/transactions?startDate=${s}&endDate=${e}`,
        ),
        apiFetch<FinanceSummaryData>(`/api/finance/summary?startDate=${s}&endDate=${e}`),
      ]);
      setTransactions(txList);
      setSummary(nextSummary);
      setBudgets([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载区间账单失败");
    } finally {
      setLoadingRange(false);
    }
  }

  async function loadAllRange(updateUrl = true) {
    setLoadingRange(true);
    setHoveredTrendPoint(null);
    setRangeMode("all");
    setActivePreset("all");
    if (updateUrl) {
      router.replace(`${pathname}?range=all`, { scroll: false });
    }
    try {
      const [txList, nextSummary] = await Promise.all([
        apiFetch<FinanceTransactionItem[]>("/api/finance/transactions"),
        apiFetch<FinanceSummaryData>("/api/finance/summary?all=1"),
      ]);
      setTransactions(txList);
      setSummary(nextSummary);
      setBudgets([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载全部账单失败");
    } finally {
      setLoadingRange(false);
    }
  }

  async function reloadCurrentRange() {
    if (rangeMode === "all") {
      await loadAllRange(false);
    } else if (rangeMode === "custom") {
      await loadCustomRange(startDate, endDate, activePreset, false);
    } else {
      await loadMonth(month, false, activePreset);
    }
  }

  function handleSelectPreset(preset: FinanceRangePreset) {
    if (preset === "month") {
      void loadMonth(currentMonthKey, true, "month");
      return;
    }
    if (preset === "last_month") {
      void loadMonth(shiftMonthKey(currentMonthKey, -1), true, "last_month");
      return;
    }
    if (preset === "all") {
      void loadAllRange(true);
      return;
    }
    if (preset === "custom") {
      const s = summary.startDate ?? `${month}-01`;
      const e = summary.endDate ?? todayYmd;
      void loadCustomRange(s, e, "custom", true);
      return;
    }
    const { startDate: s, endDate: e } = computeRangeForPreset(preset, todayYmd);
    void loadCustomRange(s, e, preset, true);
  }

  const allCategoriesInView = useMemo(() => {
    const set = new Set<string>([
      ...config.categories.expense,
      ...config.categories.income,
      ...config.categories.transfer,
    ]);
    for (const tx of transactions) set.add(tx.category);
    return [...set];
  }, [config.categories.expense, config.categories.income, config.categories.transfer, transactions]);

  const allAccountsInView = useMemo(() => {
    const set = new Set<string>(config.accounts);
    for (const tx of transactions) set.add(tx.accountName);
    return [...set];
  }, [config.accounts, transactions]);

  const visibleTransactions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.txType !== typeFilter) return false;
      if (categoryFilter && tx.category !== categoryFilter) return false;
      if (accountFilter && tx.accountName !== accountFilter) return false;
      if (!q) return true;
      return (
        tx.category.toLowerCase().includes(q) ||
        tx.accountName.toLowerCase().includes(q) ||
        (tx.counterparty?.toLowerCase().includes(q) ?? false) ||
        (tx.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [accountFilter, categoryFilter, query, transactions, typeFilter]);

  const maxTrendCents = useMemo(
    () =>
      summary.trendPoints.reduce(
        (max, item) => Math.max(max, item.incomeCents, item.expenseCents),
        100,
      ),
    [summary.trendPoints],
  );

  function openNewTx() {
    setEditingTx(null);
    setTxType("expense");
    setAmountYuan("");
    setCategory(config.categories.expense[0] ?? FALLBACK_CATEGORY_BY_TYPE.expense);
    setAccountName(config.accounts[0] ?? DEFAULT_ACCOUNT_NAME);
    setOccurredOn(
      rangeMode === "month"
        ? month === currentMonthKey
          ? todayYmd
          : `${month}-01`
        : endDate || todayYmd,
    );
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
        category: category.trim() || FALLBACK_CATEGORY_BY_TYPE[txType],
        accountName: accountName.trim() || config.accounts[0] || DEFAULT_ACCOUNT_NAME,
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
      await Promise.all([refreshConfigBundle(), reloadCurrentRange()]);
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
      await Promise.all([refreshConfigBundle(), reloadCurrentRange()]);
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
      const targetMonth = rangeMode === "month" ? month : currentMonthKey;
      await apiFetch("/api/finance/budgets", {
        method: "PUT",
        ...jsonBody({
          periodKey: targetMonth,
          category: budgetCategory,
          limitCents: Math.round(parsed * 100),
        }),
      });
      toast.success(parsed === 0 ? "已清除预算" : "预算已更新");
      setBudgetYuan("");
      await loadMonth(targetMonth, rangeMode !== "month");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存预算失败");
    } finally {
      setSavingBudget(false);
    }
  }

  async function handleImported(result: FinanceImportResult) {
    setConfigBundle(result.configBundle);
    if (result.dateRange) {
      const { minDate, maxDate } = result.dateRange;
      const inCurrentMonth =
        rangeMode === "month" && minDate.slice(0, 7) <= month && maxDate.slice(0, 7) >= month;
      const inCurrentCustom =
        rangeMode === "custom" && minDate <= endDate && maxDate >= startDate;

      if (rangeMode === "all" || inCurrentMonth || inCurrentCustom) {
        await reloadCurrentRange();
      } else if (minDate.slice(0, 7) === maxDate.slice(0, 7)) {
        await loadMonth(minDate.slice(0, 7), true);
      } else {
        await loadCustomRange(minDate, maxDate, "custom", true);
      }
    } else {
      await reloadCurrentRange();
    }
  }

  const categoryPresets = config.categories[txType];
  const txAccountOptions = config.accounts.includes(accountName)
    ? config.accounts
    : [accountName, ...config.accounts];

  const budgetCategoryOptions = [
    { value: "__all__", label: "本月总预算" },
    ...config.categories.expense.map((c) => ({ value: c, label: c })),
  ];

  const isSingleMonth = summary.rangeMode === "month";
  const avgDailyExpenseCents =
    summary.dayCount > 0 ? Math.round(summary.monthExpenseCents / summary.dayCount) : 0;

  const displayedCategories = showAllCategories
    ? summary.expenseByCategory
    : summary.expenseByCategory.slice(0, 6);

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">财务账户</h1>
            <p className="mt-2 text-sm text-muted">
              记录收支流水、自定义账户与分类体系，支持微信 / 支付宝 XLSX 与 CSV 智能映射导入及任意时段统计。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setSettingsDialogOpen(true)}>
              <Settings2 className="size-3.5" />
              自定义设置
            </Button>
            <Button size="sm" variant="outline" onClick={() => setImportDialogOpen(true)}>
              <Upload className="size-3.5" />
              导入账单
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
        </div>

        {/* Date range selector bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGE_PRESET_TABS.map((item) => {
              const active = activePreset === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectPreset(item.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rangeMode === "month" ? (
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
                  {loadingRange ? "加载中…" : month}
                </span>
                <button
                  type="button"
                  onClick={() => void loadMonth(shiftMonthKey(month, 1))}
                  className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                  aria-label="下一月"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            ) : rangeMode === "custom" ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    if (!nextStart) return;
                    const nextEnd = nextStart > endDate ? nextStart : endDate;
                    void loadCustomRange(nextStart, nextEnd, "custom", true);
                  }}
                  aria-label="统计开始日期"
                  className="h-8 w-[138px] text-xs"
                />
                <span className="text-xs text-muted">至</span>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    if (!nextEnd) return;
                    const nextStart = nextEnd < startDate ? nextEnd : startDate;
                    void loadCustomRange(nextStart, nextEnd, "custom", true);
                  }}
                  aria-label="统计结束日期"
                  className="h-8 w-[138px] text-xs"
                />
                {loadingRange ? <span className="font-mono text-xs text-muted">加载中…</span> : null}
              </div>
            ) : (
              <span className="rounded-xl border border-line bg-surface px-3 py-1.5 font-mono text-xs text-muted">
                {loadingRange ? "加载中…" : summary.rangeLabel}
              </span>
            )}
          </div>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard
          label={isSingleMonth ? "本月支出" : "区间支出"}
          value={formatYuan(summary.monthExpenseCents)}
          sub={
            isSingleMonth
              ? summary.totalBudgetCents
                ? `总预算 ${formatYuan(summary.totalBudgetCents)}`
                : "未设置总预算"
              : `日均 ${formatYuan(avgDailyExpenseCents)}（${summary.dayCount} 天）`
          }
          accent="var(--apple-red)"
        />
        <SummaryCard
          label={isSingleMonth ? "本月收入" : "区间收入"}
          value={formatYuan(summary.monthIncomeCents)}
          sub={isSingleMonth ? `${month} 累计` : summary.rangeLabel}
          accent="var(--apple-green)"
        />
        <SummaryCard
          label={isSingleMonth ? "本月结余" : "区间净结余"}
          value={formatYuan(summary.monthNetCents, true)}
          sub={summary.monthNetCents >= 0 ? "现金流为正" : "该时段支出大于收入"}
          accent="var(--apple-blue)"
        />
        {isSingleMonth ? (
          <SummaryCard
            label={`${summary.year} 年度净结余`}
            value={formatYuan(summary.yearNetCents, true)}
            sub={`支出 ${formatYuan(summary.yearExpenseCents)}`}
            accent="var(--apple-orange)"
          />
        ) : (
          <SummaryCard
            label="区间记账笔数"
            value={`${summary.txCount} 笔`}
            sub={`共覆盖 ${summary.dayCount} 天`}
            accent="var(--apple-orange)"
          />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* Adaptive Trend Chart */}
        <section className="surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <h2 className="text-base font-semibold tracking-tight">
              {isSingleMonth
                ? `${summary.year} 年度月度收支趋势`
                : summary.trendGranularity === "day"
                  ? `每日收支趋势（${summary.dayCount} 天）`
                  : `月度收支趋势（${summary.trendPoints.length} 个月）`}
            </h2>
            {hoveredTrendPoint ? (
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                <span className="font-medium text-ink">{hoveredTrendPoint.key}</span>
                <span className="text-[var(--apple-green)]">
                  收 {formatYuan(hoveredTrendPoint.incomeCents)}
                </span>
                <span className="text-[var(--apple-red)]">
                  支 {formatYuan(hoveredTrendPoint.expenseCents)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[var(--apple-green)]" /> 收入
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[var(--apple-red)]" /> 支出
                </span>
              </div>
            )}
          </div>

          {summary.trendPoints.length === 0 ? (
            <p className="py-16 text-center text-xs text-muted">当前时间段暂无收支数据</p>
          ) : (() => {
            const points = summary.trendPoints;
            const len = points.length;
            const needsScroll = len > 45;
            const gapClass = len <= 14 ? "gap-1.5" : len <= 32 ? "gap-0.5" : "gap-[2px]";
            const barWidthClass =
              len <= 14 ? "w-2" : len <= 32 ? "w-1 sm:w-1.5" : "w-1";

            // Sample at most 6 evenly spaced axis labels (always including first & last) when dense
            const sampledAxisLabels: FinanceTrendPoint[] = [];
            if (len > 12) {
              const tickCount = 6;
              const seenIdx = new Set<number>();
              for (let i = 0; i < tickCount; i += 1) {
                const idx = Math.round((i * (len - 1)) / (tickCount - 1));
                if (!seenIdx.has(idx)) {
                  seenIdx.add(idx);
                  sampledAxisLabels.push(points[idx]!);
                }
              }
            }

            return (
              <div className={cn("mt-5", needsScroll && "overflow-x-auto pb-1")}>
                <div className={cn(needsScroll && "min-w-[720px]")}>
                  <div
                    className={cn("grid h-40 items-end", gapClass)}
                    style={{
                      gridTemplateColumns: `repeat(${len}, minmax(${needsScroll ? "14px" : "0px"}, 1fr))`,
                    }}
                  >
                    {points.map((item) => {
                      const incH = Math.round((item.incomeCents / maxTrendCents) * 100);
                      const expH = Math.round((item.expenseCents / maxTrendCents) * 100);
                      const isCurrent = isSingleMonth && item.clickableMonth === month;
                      const isHovered = hoveredTrendPoint?.key === item.key;
                      const interactive = Boolean(item.clickableMonth);

                      return (
                        <button
                          key={item.key}
                          type="button"
                          disabled={!interactive}
                          onMouseEnter={() => setHoveredTrendPoint(item)}
                          onMouseLeave={() => setHoveredTrendPoint((prev) => (prev?.key === item.key ? null : prev))}
                          onClick={() => {
                            if (item.clickableMonth) void loadMonth(item.clickableMonth);
                          }}
                          title={`${item.key}\n收入：${formatYuan(item.incomeCents)}\n支出：${formatYuan(item.expenseCents)}`}
                          className={cn(
                            "group flex h-full min-w-0 flex-col items-center justify-end rounded-t-md py-0.5 transition-colors",
                            interactive ? "cursor-pointer" : "cursor-default",
                            isCurrent
                              ? "bg-surface-2/80"
                              : isHovered
                                ? "bg-surface-2/60"
                                : "hover:bg-surface-2/40",
                          )}
                        >
                          <div className="flex w-full flex-1 items-end justify-center gap-[2px]">
                            <div
                              className={cn(
                                "rounded-t transition-all",
                                barWidthClass,
                                item.incomeCents > 0
                                  ? "bg-[var(--apple-green)]/85"
                                  : "h-[2px] bg-[var(--apple-green)]/25",
                              )}
                              style={
                                item.incomeCents > 0
                                  ? { height: `${Math.max(6, incH)}%` }
                                  : undefined
                              }
                            />
                            <div
                              className={cn(
                                "rounded-t transition-all",
                                barWidthClass,
                                item.expenseCents > 0
                                  ? "bg-[var(--apple-red)]/85"
                                  : "h-[2px] bg-[var(--apple-red)]/25",
                              )}
                              style={
                                item.expenseCents > 0
                                  ? { height: `${Math.max(6, expH)}%` }
                                  : undefined
                              }
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* X-axis tick row */}
                  {len <= 12 ? (
                    <div
                      className={cn("mt-1.5 grid border-t border-line/60 pt-2", gapClass)}
                      style={{
                        gridTemplateColumns: `repeat(${len}, minmax(0px, 1fr))`,
                      }}
                    >
                      {points.map((item) => {
                        const isCurrent = isSingleMonth && item.clickableMonth === month;
                        return (
                          <span
                            key={`lbl-${item.key}`}
                            className={cn(
                              "truncate text-center font-mono text-[11px]",
                              isCurrent ? "font-semibold text-[var(--accent)]" : "text-muted",
                            )}
                          >
                            {item.label}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center justify-between border-t border-line/60 px-0.5 pt-2 font-mono text-[11px] text-muted">
                      {sampledAxisLabels.map((item) => (
                        <span key={`lbl-${item.key}`} className="whitespace-nowrap">
                          {item.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>

        {/* Category breakdown + budgets */}
        <section className="surface-card p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-base font-semibold tracking-tight">
              {isSingleMonth ? "分类支出与预算" : "区间分类支出占比"}
            </h2>
            {isSingleMonth ? (
              <button
                type="button"
                onClick={() => setBudgetDialogOpen(true)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                配置预算
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void loadMonth(currentMonthKey, true, "month")}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                切回本月预算
              </button>
            )}
          </div>

          {!isSingleMonth ? (
            <p className="mt-3 rounded-lg border border-line bg-surface-2/40 px-3 py-2 text-[11px] text-muted">
              当前为指定时间段汇总视图，月度预算对比仅在单月模式下展示。
            </p>
          ) : summary.totalBudgetCents ? (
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

          {displayedCategories.length > 0 ? (
            <>
              <ul className="mt-3 space-y-2.5">
                {displayedCategories.map((row) => {
                  const over = row.budgetCents !== null && row.amountCents > row.budgetCents;
                  const maxVal = row.budgetCents ?? Math.max(summary.monthExpenseCents, 1);
                  return (
                    <li key={row.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{row.category}</span>
                        <span
                          className={cn(
                            "font-mono tabular-nums",
                            over ? "text-[var(--apple-red)]" : "text-muted",
                          )}
                        >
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
              {summary.expenseByCategory.length > 6 ? (
                <button
                  type="button"
                  onClick={() => setShowAllCategories((v) => !v)}
                  className="mt-3 text-xs text-muted hover:text-ink"
                >
                  {showAllCategories
                    ? "收起分类列表"
                    : `查看全部分类（共 ${summary.expenseByCategory.length} 项）`}
                </button>
              ) : null}
            </>
          ) : (
            <p className="py-10 text-center text-xs text-muted">该时间段暂无支出记录</p>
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
              value={accountFilter}
              onChange={setAccountFilter}
              size="sm"
              className="w-[132px]"
              aria-label="按账户筛选"
              options={[
                { value: "", label: "全部账户" },
                ...allAccountsInView.map((a) => ({ value: a, label: a })),
              ]}
            />
            <Select
              value={categoryFilter}
              onChange={setCategoryFilter}
              size="sm"
              className="w-[132px]"
              aria-label="按分类筛选"
              options={[
                { value: "", label: "全部分类" },
                ...allCategoriesInView.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        {visibleTransactions.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="size-8" />}
            title="当前筛选下暂无流水"
            description="可点击右上角「记一笔」手工录入，或导入微信/支付宝账单（XLSX / CSV）。"
          />
        ) : (
          <div className="surface-card divide-y divide-line overflow-hidden">
            {visibleTransactions.map((tx) => {
              const meta = TX_TYPE_META[tx.txType];
              return (
                <div
                  key={tx.id}
                  onContextMenu={(e) => {
                    const summaryTitle = tx.counterparty || tx.note || tx.category;
                    const formattedAmount = `${meta.sign}${formatYuan(tx.amountCents)}`;
                    openContextMenu(e, {
                      title: `${summaryTitle} · ${formattedAmount}`,
                      subtitle: `${tx.occurredOn} · ${tx.accountName}`,
                      items: [
                        {
                          type: "item",
                          label: "编辑流水",
                          icon: <Edit3 />,
                          onSelect: () => openEditTx(tx),
                        },
                        {
                          type: "item",
                          label: "复制金额与摘要",
                          icon: <Copy />,
                          onSelect: () => {
                            void navigator.clipboard.writeText(
                              `${tx.occurredOn} ${tx.category} ${summaryTitle} ${formattedAmount}`,
                            );
                            toast.success("已复制流水摘要");
                          },
                        },
                        { type: "separator" },
                        {
                          type: "item",
                          label: "删除流水",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () => setDeletingTx(tx),
                        },
                      ],
                    });
                  }}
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
                        {formatSourceTag(tx.source)}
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
                    setCategory(config.categories[t][0] ?? FALLBACK_CATEGORY_BY_TYPE[t]);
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
                  value={accountName}
                  onChange={setAccountName}
                  size="sm"
                  options={txAccountOptions.map((a) => ({ value: a, label: a }))}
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
        <DialogContent title={`设置 ${rangeMode === "month" ? month : currentMonthKey} 月度预算`}>
          <div className="space-y-4">
            <form
              onSubmit={submitBudget}
              className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3.5"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>预算范围</Label>
                  <Select
                    value={budgetCategory}
                    onChange={setBudgetCategory}
                    size="sm"
                    options={budgetCategoryOptions}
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

      <FinanceImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        config={config}
        onImported={(res) => void handleImported(res)}
      />

      <FinanceSettingsDialog
        open={settingsDialogOpen}
        onOpenChange={setSettingsDialogOpen}
        bundle={configBundle}
        onConfigUpdated={(next) => {
          setConfigBundle(next);
          void reloadCurrentRange();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingTx)}
        onOpenChange={(open) => {
          if (!open) setDeletingTx(null);
        }}
        onConfirm={() => void confirmDeleteTx()}
        loading={deleteBusy}
        title="删除这条账单记录？"
        description="删除后无法恢复，并会重新计算当前时段统计与预算进度。"
      />
    </div>
  );
}

function endDateFallback(initialEndDate: string, todayYmd: string): string {
  return initialEndDate || todayYmd;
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
