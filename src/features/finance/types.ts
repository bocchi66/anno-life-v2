import type { FinanceBudget, FinanceTransaction, FinanceTxType } from "@/db/schema";
import type { FinanceSummaryResult } from "@/lib/finance";
import { toDateOnly } from "@/lib/utils";

export interface FinanceTransactionItem {
  id: string;
  txType: FinanceTxType;
  amountCents: number;
  currency: string;
  category: string;
  accountName: string;
  counterparty: string | null;
  note: string | null;
  occurredOn: string;
  occurredAt: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceBudgetItem {
  id: string;
  periodKey: string;
  category: string;
  limitCents: number;
}

export type FinanceSummaryData = FinanceSummaryResult;

export function serializeFinanceTx(row: FinanceTransaction): FinanceTransactionItem {
  return {
    id: row.id,
    txType: row.txType,
    amountCents: row.amountCents,
    currency: row.currency,
    category: row.category,
    accountName: row.accountName,
    counterparty: row.counterparty ?? null,
    note: row.note ?? null,
    occurredOn: toDateOnly(row.occurredOn),
    occurredAt: new Date(row.occurredAt).toISOString(),
    source: row.source,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeFinanceBudget(row: FinanceBudget): FinanceBudgetItem {
  return {
    id: row.id,
    periodKey: row.periodKey,
    category: row.category,
    limitCents: row.limitCents,
  };
}

export function formatYuan(cents: number, signed = false): string {
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!signed) return cents < 0 ? `-¥${formatted}` : `¥${formatted}`;
  if (cents > 0) return `+¥${formatted}`;
  if (cents < 0) return `-¥${formatted}`;
  return `¥${formatted}`;
}

export function shiftMonthKey(ym: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  const y = m ? Number(m[1]) : new Date().getFullYear();
  const mon0 = m ? Number(m[2]) - 1 + deltaMonths : new Date().getMonth() + deltaMonths;
  const targetYear = y + Math.floor(mon0 / 12);
  const targetMon = ((mon0 % 12) + 12) % 12;
  return `${targetYear}-${String(targetMon + 1).padStart(2, "0")}`;
}

export const EXPENSE_CATEGORIES = [
  "餐饮",
  "交通",
  "日用购物",
  "居住通讯",
  "数码订阅",
  "休闲娱乐",
  "学习成长",
  "医疗健康",
  "其他",
] as const;

export const INCOME_CATEGORIES = [
  "工资奖金",
  "理财收益",
  "副业兼职",
  "报销退款",
  "其他收入",
] as const;

export const TRANSFER_CATEGORIES = ["转账理财", "账户互转", "还信用卡"] as const;

export const ACCOUNT_PRESETS = [
  "默认账户",
  "微信支付",
  "支付宝",
  "银行卡",
  "现金",
] as const;

export const TX_TYPE_META: Record<
  FinanceTxType,
  { label: string; sign: string; toneClass: string }
> = {
  expense: {
    label: "支出",
    sign: "-",
    toneClass:
      "border-[var(--primitive-destructive-border)] bg-[var(--primitive-destructive-surface)] text-[var(--apple-red)]",
  },
  income: {
    label: "收入",
    sign: "+",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  transfer: {
    label: "转账/不计收支",
    sign: "",
    toneClass: "border-line bg-surface-2 text-muted",
  },
};
