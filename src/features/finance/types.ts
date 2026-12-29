import type { FinanceBudget, FinanceTransaction, FinanceTxType } from "@/db/schema";
import type { FinanceConfigBundle, FinanceSummaryResult } from "@/lib/finance";
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TRANSFER_CATEGORIES,
} from "@/lib/finance-config";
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
export type { FinanceConfigBundle };

export type FinanceRangePreset =
  | "month"
  | "last_month"
  | "last_30d"
  | "quarter"
  | "year"
  | "all"
  | "custom";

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

export function shiftDateYmd(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function computeRangeForPreset(
  preset: "last_30d" | "quarter" | "year",
  todayYmd: string,
): { startDate: string; endDate: string } {
  const pad2 = (n: number) => String(n).padStart(2, "0");
  if (preset === "last_30d") {
    return { startDate: shiftDateYmd(todayYmd, -29), endDate: todayYmd };
  }
  if (preset === "quarter") {
    const y = Number(todayYmd.slice(0, 4));
    const m = Number(todayYmd.slice(5, 7));
    const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
    const qEndMonth = qStartMonth + 2;
    const lastDay = new Date(Date.UTC(y, qEndMonth, 0)).getUTCDate();
    return {
      startDate: `${y}-${pad2(qStartMonth)}-01`,
      endDate: `${y}-${pad2(qEndMonth)}-${pad2(lastDay)}`,
    };
  }
  const y = Number(todayYmd.slice(0, 4));
  return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
}

export const EXPENSE_CATEGORIES = DEFAULT_EXPENSE_CATEGORIES;
export const INCOME_CATEGORIES = DEFAULT_INCOME_CATEGORIES;
export const TRANSFER_CATEGORIES = DEFAULT_TRANSFER_CATEGORIES;
export const ACCOUNT_PRESETS = DEFAULT_ACCOUNTS;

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
