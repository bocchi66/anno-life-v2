import type { FinanceTxType } from "@/db/schema";

export interface FinanceCategoryMappingRule {
  rawCategory: string;
  txType: FinanceTxType;
  targetCategory: string;
}

export interface FinanceConfig {
  accounts: string[];
  categories: {
    expense: string[];
    income: string[];
    transfer: string[];
  };
  categoryMappings: FinanceCategoryMappingRule[];
  accountMappings: Record<string, string>;
}

export interface FinanceImportMappingOverride {
  mode: "map" | "create" | "fallback";
  target?: string;
}

export const DEFAULT_ACCOUNT_NAME = "默认账户";

export const DEFAULT_ACCOUNTS = [
  "默认账户",
  "微信支付",
  "支付宝",
  "银行卡",
  "现金",
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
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

export const DEFAULT_INCOME_CATEGORIES = [
  "工资奖金",
  "理财收益",
  "副业兼职",
  "报销退款",
  "其他收入",
] as const;

export const DEFAULT_TRANSFER_CATEGORIES = [
  "转账理财",
  "账户互转",
  "还信用卡",
] as const;

export const FALLBACK_CATEGORY_BY_TYPE: Record<FinanceTxType, string> = {
  expense: "其他",
  income: "其他收入",
  transfer: "转账理财",
};

export const DEFAULT_FINANCE_CONFIG: FinanceConfig = {
  accounts: [...DEFAULT_ACCOUNTS],
  categories: {
    expense: [...DEFAULT_EXPENSE_CATEGORIES],
    income: [...DEFAULT_INCOME_CATEGORIES],
    transfer: [...DEFAULT_TRANSFER_CATEGORIES],
  },
  categoryMappings: [],
  accountMappings: {},
};

function dedupeCleanStrings(
  items: unknown,
  fallback: readonly string[],
  maxLen = 50,
  maxCount = 80,
): string[] {
  if (!Array.isArray(items)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxCount) break;
  }
  return out.length > 0 ? out : [...fallback];
}

export function buildCategoryMappingKey(txType: FinanceTxType, rawCategory: string): string {
  return `${txType}::${rawCategory.trim()}`;
}

export function normalizeFinanceConfig(raw: unknown): FinanceConfig {
  if (!raw || typeof raw !== "object") {
    return {
      accounts: [...DEFAULT_FINANCE_CONFIG.accounts],
      categories: {
        expense: [...DEFAULT_FINANCE_CONFIG.categories.expense],
        income: [...DEFAULT_FINANCE_CONFIG.categories.income],
        transfer: [...DEFAULT_FINANCE_CONFIG.categories.transfer],
      },
      categoryMappings: [],
      accountMappings: {},
    };
  }

  const obj = raw as Record<string, unknown>;
  const accounts = dedupeCleanStrings(obj.accounts, DEFAULT_ACCOUNTS, 50, 60);

  const catsRaw =
    obj.categories && typeof obj.categories === "object"
      ? (obj.categories as Record<string, unknown>)
      : {};

  const categories = {
    expense: dedupeCleanStrings(catsRaw.expense, DEFAULT_EXPENSE_CATEGORIES, 40, 80),
    income: dedupeCleanStrings(catsRaw.income, DEFAULT_INCOME_CATEGORIES, 40, 80),
    transfer: dedupeCleanStrings(catsRaw.transfer, DEFAULT_TRANSFER_CATEGORIES, 40, 80),
  };

  const validCatSets: Record<FinanceTxType, Set<string>> = {
    expense: new Set(categories.expense),
    income: new Set(categories.income),
    transfer: new Set(categories.transfer),
  };

  const categoryMappings: FinanceCategoryMappingRule[] = [];
  const seenCatRule = new Set<string>();
  if (Array.isArray(obj.categoryMappings)) {
    for (const rule of obj.categoryMappings) {
      if (!rule || typeof rule !== "object") continue;
      const r = rule as Record<string, unknown>;
      const txType =
        r.txType === "expense" || r.txType === "income" || r.txType === "transfer"
          ? r.txType
          : null;
      const rawCategory =
        typeof r.rawCategory === "string" ? r.rawCategory.trim().slice(0, 60) : "";
      const targetCategory =
        typeof r.targetCategory === "string" ? r.targetCategory.trim().slice(0, 40) : "";
      if (!txType || !rawCategory || !targetCategory) continue;
      if (!validCatSets[txType].has(targetCategory)) continue;
      const key = buildCategoryMappingKey(txType, rawCategory);
      if (seenCatRule.has(key)) continue;
      seenCatRule.add(key);
      categoryMappings.push({ rawCategory, txType, targetCategory });
    }
  }

  const validAccountSet = new Set(accounts);
  const accountMappings: Record<string, string> = {};
  if (obj.accountMappings && typeof obj.accountMappings === "object") {
    for (const [k, v] of Object.entries(obj.accountMappings as Record<string, unknown>)) {
      const rawAcc = k.trim().slice(0, 60);
      const targetAcc = typeof v === "string" ? v.trim().slice(0, 50) : "";
      if (!rawAcc || !targetAcc || !validAccountSet.has(targetAcc)) continue;
      accountMappings[rawAcc] = targetAcc;
    }
  }

  return {
    accounts,
    categories,
    categoryMappings,
    accountMappings,
  };
}

export function parseFinanceConfig(raw: unknown): FinanceConfig {
  if (raw === null || raw === undefined || raw === "") {
    return normalizeFinanceConfig(null);
  }
  if (typeof raw === "string") {
    try {
      return normalizeFinanceConfig(JSON.parse(raw));
    } catch {
      return normalizeFinanceConfig(null);
    }
  }
  return normalizeFinanceConfig(raw);
}

export function serializeFinanceConfig(config: FinanceConfig): string {
  return JSON.stringify(normalizeFinanceConfig(config));
}
