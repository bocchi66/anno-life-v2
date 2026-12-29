import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { FinanceBudget, FinanceTransaction, FinanceTxType } from "@/db/schema";
import { parseCsv } from "@/lib/csv";
import {
  DEFAULT_ACCOUNT_NAME,
  FALLBACK_CATEGORY_BY_TYPE,
  buildCategoryMappingKey,
  normalizeFinanceConfig,
  type FinanceConfig,
  type FinanceImportMappingOverride,
} from "@/lib/finance-config";
import { getFinanceConfig, saveFinanceConfig } from "@/lib/settings";
import { toDateOnly, todayISO } from "@/lib/utils";
import type { FinanceConfigAction } from "@/lib/validation";
import { parseXlsxToMatrix } from "@/lib/xlsx";

export type FinanceBillSource =
  | "wechat_csv"
  | "alipay_csv"
  | "wechat_xlsx"
  | "alipay_xlsx";

export interface ParsedFinanceCsvRow {
  txType: FinanceTxType;
  amountCents: number;
  currency: string;
  category: string;
  accountName: string;
  counterparty: string | null;
  note: string | null;
  occurredOn: string;
  occurredAt: Date;
  source: FinanceBillSource;
  importHash: string;
  rawCategory?: string | null;
  rawAccount?: string | null;
}

export interface UnmatchedCategoryItem {
  key: string;
  txType: FinanceTxType;
  rawCategory: string;
  count: number;
  suggestedCategory: string;
}

export interface UnmatchedAccountItem {
  rawAccount: string;
  count: number;
  suggestedAccount: string;
}

export interface FinanceCsvParseResult {
  source: FinanceBillSource;
  fileFormat: "csv" | "xlsx";
  rows: ParsedFinanceCsvRow[];
  skippedCount: number;
  unmatchedCategories: UnmatchedCategoryItem[];
  unmatchedAccounts: UnmatchedAccountItem[];
  dateRange: { minDate: string; maxDate: string } | null;
}

export interface FinanceParseOptions {
  fileFormat?: "csv" | "xlsx";
  config?: FinanceConfig;
  categoryOverrides?: Record<string, FinanceImportMappingOverride>;
  accountOverrides?: Record<string, FinanceImportMappingOverride>;
}

export interface FinanceCategoryBreakdown {
  category: string;
  amountCents: number;
  budgetCents: number | null;
  pct: number;
}

export interface FinanceMonthlyTrendItem {
  month: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface FinanceTrendPoint {
  key: string;
  label: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  clickableMonth?: string;
}

export interface FinanceSummaryResult {
  periodKey: string;
  year: number;
  rangeMode: "month" | "custom" | "all";
  startDate: string | null;
  endDate: string | null;
  rangeLabel: string;
  dayCount: number;
  txCount: number;
  monthIncomeCents: number;
  monthExpenseCents: number;
  monthNetCents: number;
  yearIncomeCents: number;
  yearExpenseCents: number;
  yearNetCents: number;
  totalBudgetCents: number | null;
  expenseByCategory: FinanceCategoryBreakdown[];
  monthlyTrend: FinanceMonthlyTrendItem[];
  trendGranularity: "day" | "month";
  trendPoints: FinanceTrendPoint[];
}

export interface FinanceConfigBundle {
  config: FinanceConfig;
  accountUsage: Record<string, number>;
  categoryUsage: {
    expense: Record<string, number>;
    income: Record<string, number>;
    transfer: Record<string, number>;
  };
  unmanagedAccounts: Array<{ name: string; count: number }>;
  unmanagedCategories: {
    expense: Array<{ name: string; count: number }>;
    income: Array<{ name: string; count: number }>;
    transfer: Array<{ name: string; count: number }>;
  };
}

const NOISE_RAW_CATEGORY_RE =
  /^(其他|其他收入|转账理财|商户消费|扫二维码付款|二维码收款|普通交易|转账|\/)$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function monthBounds(periodKey: string): { startDate: string; endDate: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(periodKey.trim());
  if (!m) {
    const today = todayISO();
    return monthBounds(today.slice(0, 7));
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${year}-${pad2(month)}-01`,
    endDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
}

function addDaysYmd(ymd: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function diffDaysInclusive(startYmd: string, endYmd: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startYmd);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endYmd);
  if (!m1 || !m2) return 1;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
}

function listMonthsBetween(startYm: string, endYm: string): string[] {
  const m1 = /^(\d{4})-(\d{2})$/.exec(startYm);
  const m2 = /^(\d{4})-(\d{2})$/.exec(endYm);
  if (!m1 || !m2) return [];
  let y = Number(m1[1]);
  let m = Number(m1[2]);
  const ey = Number(m2[1]);
  const em = Number(m2[2]);
  const out: string[] = [];
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${pad2(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length > 240) break;
  }
  return out;
}

function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, "\\$&");
}

export function decodeCsvBuffer(buffer: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("gb18030").decode(buffer);
  }
}

export function matchBuiltinCategoryKeyword(
  txType: FinanceTxType,
  counterparty: string,
  product: string,
  rawCategory: string,
): string | null {
  const hay = `${counterparty} ${product} ${rawCategory}`.toLowerCase();

  if (txType === "income") {
    if (/工资|薪资|薪酬|奖金|绩效|年终/.test(hay)) return "工资奖金";
    if (/理财|利息|分红|基金|股票|收益|余额宝/.test(hay)) return "理财收益";
    if (/兼职|稿费|外快|咨询|副业/.test(hay)) return "副业兼职";
    if (/退款|返现|报销|红包/.test(hay)) return "报销退款";
    return null;
  }

  if (txType === "transfer") {
    return "转账理财";
  }

  if (/餐饮|美食|星巴克|瑞幸|麦当劳|肯德基|美团|饿了么|奶茶|咖啡|外卖|食堂|火锅|烧烤|面包|饮品/.test(hay)) {
    return "餐饮";
  }
  if (/地铁|公交|打车|滴滴|高德|出行|高铁|铁路|12306|航空|机票|加油|停车|高速|共享单车/.test(hay)) {
    return "交通";
  }
  if (/房租|水电|燃气|物业|宽带|话费|电费|水费|充值|联通|移动|电信/.test(hay)) {
    return "居住通讯";
  }
  if (/京东|淘宝|拼多多|天猫|超市|便利店|7-11|全家|罗森|屈臣氏|日用|百货/.test(hay)) {
    return "日用购物";
  }
  if (/苹果|apple|steam|任天堂|sony|数码|键盘|手机|电脑|耳机|软件|会员|icloud|chatgpt|云服务/.test(hay)) {
    return "数码订阅";
  }
  if (/电影|游戏|演出|门票|旅游|酒店|民宿|娱乐|bgm|网易云|spotify|bilibili/.test(hay)) {
    return "休闲娱乐";
  }
  if (/书|kindle|得到|课程|教育|考试|培训|文具/.test(hay)) {
    return "学习成长";
  }
  if (/医院|药房|药店|体检|牙科|医疗|挂号|诊所/.test(hay)) {
    return "医疗健康";
  }
  return null;
}

export function inferFinanceCategory(
  txType: FinanceTxType,
  counterparty: string,
  product: string,
  rawCategory: string,
): string {
  const matched = matchBuiltinCategoryKeyword(txType, counterparty, product, rawCategory);
  if (matched) return matched;

  if (txType === "income") {
    return rawCategory && rawCategory !== "/" ? rawCategory : "其他收入";
  }
  if (txType === "transfer") {
    return "转账理财";
  }

  const cleaned = rawCategory.replace(/^\/+|\/+$/g, "").trim();
  if (cleaned && !NOISE_RAW_CATEGORY_RE.test(cleaned)) {
    return cleaned.slice(0, 30);
  }
  return "其他";
}

function parseAmountCents(raw: string): number | null {
  const cleaned = raw.replace(/[¥￥,\s]/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n === 0) return null;
  const cents = Math.round(Math.abs(n) * 100);
  return cents > 0 ? cents : null;
}

function parseTxTimestamp(raw: string): { occurredOn: string; occurredAt: Date } | null {
  const trimmed = raw.trim();
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(
    trimmed,
  );
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hh = Number(m[4] ?? 12);
  const mm = Number(m[5] ?? 0);
  const ss = Number(m[6] ?? 0);
  const occurredOn = `${year}-${pad2(month)}-${pad2(day)}`;
  const occurredAt = new Date(
    `${occurredOn}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+08:00`,
  );
  if (Number.isNaN(occurredAt.getTime())) return null;
  return { occurredOn, occurredAt };
}

function resolvePlatformDefaultAccount(isWechat: boolean, config: FinanceConfig): string {
  const preferred = isWechat ? "微信支付" : "支付宝";
  if (config.accounts.includes(preferred)) return preferred;
  return config.accounts[0] ?? DEFAULT_ACCOUNT_NAME;
}

function resolveConfiguredCategory(
  txType: FinanceTxType,
  status: string,
  counterparty: string,
  product: string,
  rawCategory: string,
  config: FinanceConfig,
  overrides: Record<string, FinanceImportMappingOverride> | undefined,
  unmatchedMap: Map<string, UnmatchedCategoryItem>,
): { category: string; rawCategory: string | null } {
  const list = config.categories[txType];
  const fallback = list.includes(FALLBACK_CATEGORY_BY_TYPE[txType])
    ? FALLBACK_CATEGORY_BY_TYPE[txType]
    : (list[0] ?? FALLBACK_CATEGORY_BY_TYPE[txType]);
  const cleanedRaw = rawCategory.replace(/^\/+|\/+$/g, "").trim().slice(0, 60);

  if (txType === "income" && /退款/.test(status) && list.includes("报销退款")) {
    return { category: "报销退款", rawCategory: cleanedRaw || null };
  }

  const ruleKey = cleanedRaw ? buildCategoryMappingKey(txType, cleanedRaw) : "";
  const override = ruleKey ? overrides?.[ruleKey] : undefined;
  if (override) {
    if (override.mode === "create" && cleanedRaw) {
      return { category: cleanedRaw.slice(0, 40), rawCategory: cleanedRaw };
    }
    if (override.mode === "map" && override.target && list.includes(override.target)) {
      return { category: override.target, rawCategory: cleanedRaw || null };
    }
    if (override.mode === "fallback") {
      return { category: fallback, rawCategory: cleanedRaw || null };
    }
  }

  if (cleanedRaw) {
    const remembered = config.categoryMappings.find(
      (r) => r.txType === txType && r.rawCategory === cleanedRaw,
    );
    if (remembered && list.includes(remembered.targetCategory)) {
      return { category: remembered.targetCategory, rawCategory: cleanedRaw };
    }
    if (list.includes(cleanedRaw)) {
      return { category: cleanedRaw, rawCategory: cleanedRaw };
    }
  }

  const keywordMatched = matchBuiltinCategoryKeyword(txType, counterparty, product, cleanedRaw);
  if (keywordMatched && list.includes(keywordMatched)) {
    return { category: keywordMatched, rawCategory: cleanedRaw || null };
  }

  if (cleanedRaw && !NOISE_RAW_CATEGORY_RE.test(cleanedRaw)) {
    const existing = unmatchedMap.get(ruleKey);
    if (existing) {
      existing.count += 1;
    } else {
      unmatchedMap.set(ruleKey, {
        key: ruleKey,
        txType,
        rawCategory: cleanedRaw,
        count: 1,
        suggestedCategory: fallback,
      });
    }
  }

  return { category: fallback, rawCategory: cleanedRaw || null };
}

function resolveConfiguredAccount(
  accountRaw: string,
  isWechat: boolean,
  config: FinanceConfig,
  overrides: Record<string, FinanceImportMappingOverride> | undefined,
  unmatchedMap: Map<string, UnmatchedAccountItem>,
): { accountName: string; rawAccount: string | null } {
  const platformDefault = resolvePlatformDefaultAccount(isWechat, config);
  const cleanedRaw = accountRaw.replace(/^\/+|\/+$/g, "").trim().slice(0, 50);
  if (!cleanedRaw) {
    return { accountName: platformDefault, rawAccount: null };
  }

  const override = overrides?.[cleanedRaw];
  if (override) {
    if (override.mode === "create") {
      return { accountName: cleanedRaw, rawAccount: cleanedRaw };
    }
    if (override.mode === "map" && override.target && config.accounts.includes(override.target)) {
      return { accountName: override.target, rawAccount: cleanedRaw };
    }
    if (override.mode === "fallback") {
      return { accountName: platformDefault, rawAccount: cleanedRaw };
    }
  }

  const mapped = config.accountMappings[cleanedRaw];
  if (mapped && config.accounts.includes(mapped)) {
    return { accountName: mapped, rawAccount: cleanedRaw };
  }

  if (config.accounts.includes(cleanedRaw)) {
    return { accountName: cleanedRaw, rawAccount: cleanedRaw };
  }

  const existing = unmatchedMap.get(cleanedRaw);
  if (existing) {
    existing.count += 1;
  } else {
    unmatchedMap.set(cleanedRaw, {
      rawAccount: cleanedRaw,
      count: 1,
      suggestedAccount: platformDefault,
    });
  }

  return { accountName: platformDefault, rawAccount: cleanedRaw };
}

export function parseFinanceMatrix(
  matrix: string[][],
  options: FinanceParseOptions = {},
): FinanceCsvParseResult {
  const fileFormat = options.fileFormat ?? "csv";

  const headerIndex = matrix.findIndex((row) => {
    const cells = row.map((c) => c.trim());
    const hasTime = cells.some((c) => c.includes("交易时间") || c.includes("交易创建时间"));
    const hasAmount = cells.some((c) => c.includes("金额"));
    return hasTime && hasAmount;
  });

  if (headerIndex === -1) {
    throw new Error(
      `未能识别 ${fileFormat.toUpperCase()} 表头，请确认文件为微信支付或支付宝导出的标准账单`,
    );
  }

  const headers = matrix[headerIndex]!.map((c) => c.trim());
  const topMeta = matrix
    .slice(0, headerIndex)
    .flat()
    .join(" ");

  const isWechat =
    /微信/.test(topMeta) ||
    headers.some((h) => h === "金额(元)" || h === "当前状态" || h === "支付方式");

  const hashPlatform: "wechat_csv" | "alipay_csv" = isWechat ? "wechat_csv" : "alipay_csv";
  const source: FinanceBillSource =
    fileFormat === "xlsx"
      ? isWechat
        ? "wechat_xlsx"
        : "alipay_xlsx"
      : hashPlatform;

  const idxOf = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const timeIdx = idxOf([/^交易时间$/, /^交易创建时间$/]);
  const typeIdx = idxOf([/^收\/支$/]);
  const amountIdx = idxOf([/^金额\(元\)$/, /^金额（元）$/, /^金额$/]);
  const categoryIdx = idxOf([/^交易分类$/, /^交易类型$/]);
  const counterpartyIdx = idxOf([/^交易对方$/]);
  const productIdx = idxOf([/^商品说明$/, /^商品$/]);
  const accountIdx = idxOf([/^支付方式$/, /^收\/付款方式$/]);
  const statusIdx = idxOf([/^当前状态$/, /^交易状态$/, /^资金状态$/]);
  const orderIdx = idxOf([/^交易单号$/, /^交易订单号$/]);
  const noteIdx = idxOf([/^备注$/]);

  if (timeIdx === -1 || amountIdx === -1) {
    throw new Error("账单缺少交易时间或金额列");
  }

  const rows: ParsedFinanceCsvRow[] = [];
  let skippedCount = 0;
  const fallbackOccurrences = new Map<string, number>();
  const unmatchedCategoriesMap = new Map<string, UnmatchedCategoryItem>();
  const unmatchedAccountsMap = new Map<string, UnmatchedAccountItem>();

  let minDate = "";
  let maxDate = "";

  for (let i = headerIndex + 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i]!;
    const cell = (idx: number) => (idx >= 0 ? (rawRow[idx] ?? "").trim() : "");

    const status = cell(statusIdx);
    const dirRaw = cell(typeIdx);
    if (
      status &&
      (/交易关闭|失败|已关闭/.test(status) ||
        (dirRaw !== "收入" && /已全额退款|全额退款/.test(status)))
    ) {
      skippedCount += 1;
      continue;
    }

    const ts = parseTxTimestamp(cell(timeIdx));
    const amountCents = parseAmountCents(cell(amountIdx));
    if (!ts || !amountCents) {
      skippedCount += 1;
      continue;
    }

    const txType: FinanceTxType =
      dirRaw === "支出"
        ? "expense"
        : dirRaw === "收入"
          ? "income"
          : "transfer";

    const counterparty = cell(counterpartyIdx);
    const product = cell(productIdx);
    const rawCategory = cell(categoryIdx);
    const accountRaw = cell(accountIdx);
    const orderId = cell(orderIdx);
    const extraNote = cell(noteIdx);

    let category: string;
    let accountName: string;
    let trackedRawCategory: string | null = null;
    let trackedRawAccount: string | null = null;

    if (options.config) {
      const resolvedCat = resolveConfiguredCategory(
        txType,
        status,
        counterparty,
        product,
        rawCategory,
        options.config,
        options.categoryOverrides,
        unmatchedCategoriesMap,
      );
      const resolvedAcc = resolveConfiguredAccount(
        accountRaw,
        isWechat,
        options.config,
        options.accountOverrides,
        unmatchedAccountsMap,
      );
      category = resolvedCat.category;
      trackedRawCategory = resolvedCat.rawCategory;
      accountName = resolvedAcc.accountName;
      trackedRawAccount = resolvedAcc.rawAccount;
    } else {
      category =
        txType === "income" && /退款/.test(status)
          ? "报销退款"
          : inferFinanceCategory(txType, counterparty, product, rawCategory);
      accountName =
        accountRaw && accountRaw !== "/"
          ? accountRaw.slice(0, 50)
          : isWechat
            ? "微信支付"
            : "支付宝";
    }

    const noteParts = [
      product && product !== "/" ? product : "",
      extraNote && extraNote !== "/" ? extraNote : "",
    ].filter(Boolean);

    let dedupToken = orderId;
    if (!dedupToken) {
      const baseKey = [
        hashPlatform,
        ts.occurredAt.toISOString(),
        ts.occurredOn,
        txType,
        String(amountCents),
        counterparty,
        product,
      ].join("|");
      const occ = (fallbackOccurrences.get(baseKey) ?? 0) + 1;
      fallbackOccurrences.set(baseKey, occ);
      dedupToken = `${baseKey}#occ:${occ}`;
    }

    const fingerprint = [
      hashPlatform,
      dedupToken,
      ts.occurredOn,
      txType,
      String(amountCents),
      counterparty,
      product,
    ].join("|");

    const importHash = createHash("sha256").update(fingerprint).digest("hex");

    if (!minDate || ts.occurredOn < minDate) minDate = ts.occurredOn;
    if (!maxDate || ts.occurredOn > maxDate) maxDate = ts.occurredOn;

    rows.push({
      txType,
      amountCents,
      currency: "CNY",
      category,
      accountName,
      counterparty: counterparty && counterparty !== "/" ? counterparty.slice(0, 120) : null,
      note: noteParts.length ? noteParts.join(" · ").slice(0, 500) : null,
      occurredOn: ts.occurredOn,
      occurredAt: ts.occurredAt,
      source,
      importHash,
      rawCategory: trackedRawCategory,
      rawAccount: trackedRawAccount,
    });
  }

  return {
    source,
    fileFormat,
    rows,
    skippedCount,
    unmatchedCategories: [...unmatchedCategoriesMap.values()],
    unmatchedAccounts: [...unmatchedAccountsMap.values()],
    dateRange: minDate && maxDate ? { minDate, maxDate } : null,
  };
}

export function parseFinanceCsv(
  text: string,
  options: FinanceParseOptions = {},
): FinanceCsvParseResult {
  const normalizedText = text.replace(/^\uFEFF/, "");
  const matrix = parseCsv(normalizedText);
  return parseFinanceMatrix(matrix, { ...options, fileFormat: "csv" });
}

export function parseFinanceXlsx(
  buffer: Buffer,
  options: FinanceParseOptions = {},
): FinanceCsvParseResult {
  const matrix = parseXlsxToMatrix(buffer);
  return parseFinanceMatrix(matrix, { ...options, fileFormat: "xlsx" });
}

export function applyImportMappingsToConfig(
  current: FinanceConfig,
  categoryOverrides: Record<string, FinanceImportMappingOverride> | undefined,
  accountOverrides: Record<string, FinanceImportMappingOverride> | undefined,
  rememberMappings = true,
): FinanceConfig {
  const next: FinanceConfig = normalizeFinanceConfig(current);
  const nextRules = new Map<
    string,
    { rawCategory: string; txType: FinanceTxType; targetCategory: string }
  >();
  for (const r of next.categoryMappings) {
    nextRules.set(buildCategoryMappingKey(r.txType, r.rawCategory), r);
  }

  if (categoryOverrides) {
    for (const [key, ov] of Object.entries(categoryOverrides)) {
      const sepIdx = key.indexOf("::");
      if (sepIdx === -1) continue;
      const txTypeRaw = key.slice(0, sepIdx);
      const rawCategory = key.slice(sepIdx + 2).trim().slice(0, 60);
      if (
        (txTypeRaw !== "expense" && txTypeRaw !== "income" && txTypeRaw !== "transfer") ||
        !rawCategory
      ) {
        continue;
      }
      const txType = txTypeRaw as FinanceTxType;
      const catList = next.categories[txType];

      if (ov.mode === "create") {
        const createdName = rawCategory.slice(0, 40);
        if (!catList.includes(createdName)) {
          catList.push(createdName);
        }
        if (rememberMappings) {
          nextRules.set(key, { rawCategory, txType, targetCategory: createdName });
        }
      } else if (ov.mode === "map" && ov.target && catList.includes(ov.target)) {
        if (rememberMappings) {
          nextRules.set(key, { rawCategory, txType, targetCategory: ov.target });
        }
      } else if (ov.mode === "fallback" && rememberMappings) {
        const fb = catList.includes(FALLBACK_CATEGORY_BY_TYPE[txType])
          ? FALLBACK_CATEGORY_BY_TYPE[txType]
          : (catList[0] ?? FALLBACK_CATEGORY_BY_TYPE[txType]);
        nextRules.set(key, { rawCategory, txType, targetCategory: fb });
      }
    }
  }

  if (accountOverrides) {
    for (const [rawAccRaw, ov] of Object.entries(accountOverrides)) {
      const rawAcc = rawAccRaw.trim().slice(0, 50);
      if (!rawAcc) continue;
      if (ov.mode === "create") {
        if (!next.accounts.includes(rawAcc)) {
          next.accounts.push(rawAcc);
        }
        if (rememberMappings) {
          next.accountMappings[rawAcc] = rawAcc;
        }
      } else if (ov.mode === "map" && ov.target && next.accounts.includes(ov.target)) {
        if (rememberMappings) {
          next.accountMappings[rawAcc] = ov.target;
        }
      } else if (ov.mode === "fallback" && rememberMappings) {
        next.accountMappings[rawAcc] = ov.target && next.accounts.includes(ov.target)
          ? ov.target
          : (next.accounts[0] ?? DEFAULT_ACCOUNT_NAME);
      }
    }
  }

  next.categoryMappings = [...nextRules.values()];
  return normalizeFinanceConfig(next);
}

export async function importFinanceCsvRows(
  rows: ParsedFinanceCsvRow[],
  dbArg?: DB,
): Promise<{ imported: number; duplicates: number }> {
  if (rows.length === 0) return { imported: 0, duplicates: 0 };
  const db = dbArg ?? (await getDb());

  const hashes = rows.map((r) => r.importHash);
  const existingHashes = new Set<string>();

  for (let i = 0; i < hashes.length; i += 400) {
    const chunk = hashes.slice(i, i + 400);
    const found = await db
      .select({ importHash: schema.financeTransactions.importHash })
      .from(schema.financeTransactions)
      .where(inArray(schema.financeTransactions.importHash, chunk));
    for (const row of found) {
      if (row.importHash) existingHashes.add(row.importHash);
    }
  }

  const seenInBatch = new Set<string>();
  const dbRows = rows
    .filter((row) => {
      if (existingHashes.has(row.importHash) || seenInBatch.has(row.importHash)) {
        return false;
      }
      seenInBatch.add(row.importHash);
      return true;
    })
    .map((r) => ({
      txType: r.txType,
      amountCents: r.amountCents,
      currency: r.currency,
      category: r.category,
      accountName: r.accountName,
      counterparty: r.counterparty,
      note: r.note,
      occurredOn: r.occurredOn,
      occurredAt: r.occurredAt,
      source: r.source,
      importHash: r.importHash,
    }));

  let imported = 0;
  for (let i = 0; i < dbRows.length; i += 200) {
    const chunk = dbRows.slice(i, i + 200);
    const inserted = await db
      .insert(schema.financeTransactions)
      .values(chunk)
      .onConflictDoNothing({ target: schema.financeTransactions.importHash })
      .returning({ id: schema.financeTransactions.id });
    imported += inserted.length;
  }

  return {
    imported,
    duplicates: rows.length - imported,
  };
}

export async function getFinanceConfigWithUsage(
  dbArg?: DB,
): Promise<FinanceConfigBundle> {
  const db = dbArg ?? (await getDb());
  const [config, accRows, catRows] = await Promise.all([
    getFinanceConfig(db),
    db
      .select({
        accountName: schema.financeTransactions.accountName,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.financeTransactions)
      .groupBy(schema.financeTransactions.accountName),
    db
      .select({
        txType: schema.financeTransactions.txType,
        category: schema.financeTransactions.category,
        c: sql<number>`count(*)::int`,
      })
      .from(schema.financeTransactions)
      .groupBy(schema.financeTransactions.txType, schema.financeTransactions.category),
  ]);

  const accountUsage: Record<string, number> = {};
  const unmanagedAccounts: Array<{ name: string; count: number }> = [];
  const managedAccountSet = new Set(config.accounts);

  for (const row of accRows) {
    const count = Number(row.c ?? 0);
    accountUsage[row.accountName] = count;
    if (!managedAccountSet.has(row.accountName)) {
      unmanagedAccounts.push({ name: row.accountName, count });
    }
  }
  unmanagedAccounts.sort((a, b) => b.count - a.count);

  const categoryUsage = {
    expense: {} as Record<string, number>,
    income: {} as Record<string, number>,
    transfer: {} as Record<string, number>,
  };
  const unmanagedCategories = {
    expense: [] as Array<{ name: string; count: number }>,
    income: [] as Array<{ name: string; count: number }>,
    transfer: [] as Array<{ name: string; count: number }>,
  };
  const managedCatSets: Record<FinanceTxType, Set<string>> = {
    expense: new Set(config.categories.expense),
    income: new Set(config.categories.income),
    transfer: new Set(config.categories.transfer),
  };

  for (const row of catRows) {
    const count = Number(row.c ?? 0);
    categoryUsage[row.txType][row.category] = count;
    if (!managedCatSets[row.txType].has(row.category)) {
      unmanagedCategories[row.txType].push({ name: row.category, count });
    }
  }
  unmanagedCategories.expense.sort((a, b) => b.count - a.count);
  unmanagedCategories.income.sort((a, b) => b.count - a.count);
  unmanagedCategories.transfer.sort((a, b) => b.count - a.count);

  return {
    config,
    accountUsage,
    categoryUsage,
    unmanagedAccounts,
    unmanagedCategories,
  };
}

async function migrateExpenseBudgets(
  db: DB,
  fromCategory: string,
  toCategory: string,
): Promise<void> {
  const fromRows = await db
    .select()
    .from(schema.financeBudgets)
    .where(eq(schema.financeBudgets.category, fromCategory));

  for (const row of fromRows) {
    const [existingTarget] = await db
      .select()
      .from(schema.financeBudgets)
      .where(
        and(
          eq(schema.financeBudgets.periodKey, row.periodKey),
          eq(schema.financeBudgets.category, toCategory),
        ),
      )
      .limit(1);

    if (existingTarget) {
      await db
        .update(schema.financeBudgets)
        .set({
          limitCents: existingTarget.limitCents + row.limitCents,
          updatedAt: new Date(),
        })
        .where(eq(schema.financeBudgets.id, existingTarget.id));
      await db
        .delete(schema.financeBudgets)
        .where(eq(schema.financeBudgets.id, row.id));
    } else {
      await db
        .update(schema.financeBudgets)
        .set({ category: toCategory, updatedAt: new Date() })
        .where(eq(schema.financeBudgets.id, row.id));
    }
  }
}

export async function mutateFinanceConfig(
  action: FinanceConfigAction,
  dbArg?: DB,
): Promise<FinanceConfigBundle> {
  const db = dbArg ?? (await getDb());
  const config = await getFinanceConfig(db);

  switch (action.action) {
    case "addAccount": {
      const name = action.name.trim();
      if (!config.accounts.includes(name)) {
        config.accounts.push(name);
      }
      await saveFinanceConfig(config, db);
      break;
    }

    case "renameAccount": {
      const from = action.from.trim();
      const to = action.to.trim();
      if (from !== to) {
        const idx = config.accounts.indexOf(from);
        if (idx >= 0) {
          if (config.accounts.includes(to)) {
            config.accounts.splice(idx, 1);
          } else {
            config.accounts[idx] = to;
          }
        } else if (!config.accounts.includes(to)) {
          config.accounts.push(to);
        }

        for (const [k, v] of Object.entries(config.accountMappings)) {
          if (v === from) config.accountMappings[k] = to;
        }

        await db
          .update(schema.financeTransactions)
          .set({ accountName: to, updatedAt: new Date() })
          .where(eq(schema.financeTransactions.accountName, from));

        await saveFinanceConfig(config, db);
      }
      break;
    }

    case "deleteAccount": {
      const name = action.name.trim();
      const migrateTo = action.migrateTo.trim();
      if (name === migrateTo) {
        throw new Error("迁移目标账户不能与待删除账户相同");
      }
      if (config.accounts.includes(name) && config.accounts.length <= 1) {
        throw new Error("至少保留一个账户");
      }

      if (!config.accounts.includes(migrateTo)) {
        config.accounts.push(migrateTo);
      }
      config.accounts = config.accounts.filter((a) => a !== name);

      for (const [k, v] of Object.entries(config.accountMappings)) {
        if (v === name) config.accountMappings[k] = migrateTo;
      }

      await db
        .update(schema.financeTransactions)
        .set({ accountName: migrateTo, updatedAt: new Date() })
        .where(eq(schema.financeTransactions.accountName, name));

      await saveFinanceConfig(config, db);
      break;
    }

    case "addCategory": {
      const name = action.name.trim();
      if (name === "__all__") {
        throw new Error("保留标识不能作为分类名称");
      }
      const list = config.categories[action.txType];
      if (!list.includes(name)) {
        list.push(name);
      }
      await saveFinanceConfig(config, db);
      break;
    }

    case "renameCategory": {
      const { txType } = action;
      const from = action.from.trim();
      const to = action.to.trim();
      if (from === "__all__" || to === "__all__") {
        throw new Error("保留标识不能重命名");
      }
      if (from !== to) {
        const list = config.categories[txType];
        const idx = list.indexOf(from);
        if (idx >= 0) {
          if (list.includes(to)) {
            list.splice(idx, 1);
          } else {
            list[idx] = to;
          }
        } else if (!list.includes(to)) {
          list.push(to);
        }

        for (const rule of config.categoryMappings) {
          if (rule.txType === txType && rule.targetCategory === from) {
            rule.targetCategory = to;
          }
        }

        await db
          .update(schema.financeTransactions)
          .set({ category: to, updatedAt: new Date() })
          .where(
            and(
              eq(schema.financeTransactions.txType, txType),
              eq(schema.financeTransactions.category, from),
            ),
          );

        if (txType === "expense") {
          await migrateExpenseBudgets(db, from, to);
        }

        await saveFinanceConfig(config, db);
      }
      break;
    }

    case "deleteCategory": {
      const { txType } = action;
      const name = action.name.trim();
      const migrateTo = action.migrateTo.trim();
      if (name === "__all__" || migrateTo === "__all__") {
        throw new Error("保留标识不能删除");
      }
      if (name === migrateTo) {
        throw new Error("迁移目标分类不能与待删除分类相同");
      }

      const list = config.categories[txType];
      if (list.includes(name) && list.length <= 1) {
        throw new Error("每种交易类型至少保留一个分类");
      }

      if (!list.includes(migrateTo)) {
        list.push(migrateTo);
      }
      config.categories[txType] = list.filter((c) => c !== name);

      for (const rule of config.categoryMappings) {
        if (rule.txType === txType && rule.targetCategory === name) {
          rule.targetCategory = migrateTo;
        }
      }

      await db
        .update(schema.financeTransactions)
        .set({ category: migrateTo, updatedAt: new Date() })
        .where(
          and(
            eq(schema.financeTransactions.txType, txType),
            eq(schema.financeTransactions.category, name),
          ),
        );

      if (txType === "expense") {
        await migrateExpenseBudgets(db, name, migrateTo);
      }

      await saveFinanceConfig(config, db);
      break;
    }

    case "deleteMappingRule": {
      if (action.kind === "account") {
        delete config.accountMappings[action.rawKey.trim()];
      } else {
        const key = action.rawKey.trim();
        config.categoryMappings = config.categoryMappings.filter((r) => {
          if (action.txType) {
            return !(r.txType === action.txType && r.rawCategory === key);
          }
          return r.rawCategory !== key && buildCategoryMappingKey(r.txType, r.rawCategory) !== key;
        });
      }
      await saveFinanceConfig(config, db);
      break;
    }
  }

  return getFinanceConfigWithUsage(db);
}

export async function listFinanceTransactions(
  filters: {
    month?: string;
    startDate?: string;
    endDate?: string;
    txType?: FinanceTxType;
    category?: string;
    accountName?: string;
    q?: string;
    limit?: number;
  } = {},
  dbArg?: DB,
): Promise<FinanceTransaction[]> {
  const db = dbArg ?? (await getDb());
  const conditions = [];

  const hasStart = filters.startDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate);
  const hasEnd = filters.endDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate);

  if (hasStart || hasEnd) {
    let s = hasStart ? filters.startDate! : filters.endDate!;
    let e = hasEnd ? filters.endDate! : filters.startDate!;
    if (s > e) [s, e] = [e, s];
    conditions.push(gte(schema.financeTransactions.occurredOn, s));
    conditions.push(lte(schema.financeTransactions.occurredOn, e));
  } else if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const { startDate, endDate } = monthBounds(filters.month);
    conditions.push(gte(schema.financeTransactions.occurredOn, startDate));
    conditions.push(lte(schema.financeTransactions.occurredOn, endDate));
  }

  if (filters.txType) {
    conditions.push(eq(schema.financeTransactions.txType, filters.txType));
  }
  if (filters.category) {
    conditions.push(eq(schema.financeTransactions.category, filters.category));
  }
  if (filters.accountName) {
    conditions.push(eq(schema.financeTransactions.accountName, filters.accountName));
  }
  if (filters.q?.trim()) {
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(
      or(
        ilike(schema.financeTransactions.category, pattern),
        ilike(schema.financeTransactions.counterparty, pattern),
        ilike(schema.financeTransactions.note, pattern),
        ilike(schema.financeTransactions.accountName, pattern),
      ),
    );
  }

  const defaultLimit = hasStart || hasEnd || !filters.month ? 1000 : 500;

  return db
    .select()
    .from(schema.financeTransactions)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(
      desc(schema.financeTransactions.occurredOn),
      desc(schema.financeTransactions.occurredAt),
      desc(schema.financeTransactions.createdAt),
    )
    .limit(filters.limit ?? defaultLimit);
}

export async function listFinanceBudgets(
  periodKey: string,
  dbArg?: DB,
): Promise<FinanceBudget[]> {
  const db = dbArg ?? (await getDb());
  return db
    .select()
    .from(schema.financeBudgets)
    .where(eq(schema.financeBudgets.periodKey, periodKey));
}

export async function upsertFinanceBudget(
  input: { periodKey: string; category: string; limitCents: number },
  dbArg?: DB,
): Promise<FinanceBudget | null> {
  const db = dbArg ?? (await getDb());
  const category = input.category.trim();

  if (input.limitCents <= 0) {
    await db
      .delete(schema.financeBudgets)
      .where(
        and(
          eq(schema.financeBudgets.periodKey, input.periodKey),
          eq(schema.financeBudgets.category, category),
        ),
      );
    return null;
  }

  const [saved] = await db
    .insert(schema.financeBudgets)
    .values({
      periodKey: input.periodKey,
      category,
      limitCents: input.limitCents,
    })
    .onConflictDoUpdate({
      target: [schema.financeBudgets.periodKey, schema.financeBudgets.category],
      set: {
        limitCents: input.limitCents,
        updatedAt: new Date(),
      },
    })
    .returning();
  return saved ?? null;
}

export async function getFinanceSummary(
  periodKey: string,
  dbArg?: DB,
  preloadedBudgets?: FinanceBudget[],
): Promise<FinanceSummaryResult> {
  return getFinanceSummaryByRange({ month: periodKey }, dbArg, preloadedBudgets);
}

export async function getFinanceSummaryByRange(
  options: {
    month?: string;
    startDate?: string;
    endDate?: string;
    all?: boolean;
  },
  dbArg?: DB,
  preloadedBudgets?: FinanceBudget[],
): Promise<FinanceSummaryResult> {
  const db = dbArg ?? (await getDb());
  const today = todayISO();

  const hasCustomDates =
    Boolean(options.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)) &&
    Boolean(options.endDate && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate));

  if (options.all) {
    const [aggTotals, monthlyRows, catRows, minMaxRow] = await Promise.all([
      db
        .select({
          txType: schema.financeTransactions.txType,
          totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(schema.financeTransactions)
        .groupBy(schema.financeTransactions.txType),
      db
        .select({
          month: sql<string>`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
          txType: schema.financeTransactions.txType,
          totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
        })
        .from(schema.financeTransactions)
        .where(ne(schema.financeTransactions.txType, "transfer"))
        .groupBy(
          sql`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
          schema.financeTransactions.txType,
        )
        .orderBy(asc(sql`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`)),
      db
        .select({
          category: schema.financeTransactions.category,
          totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
        })
        .from(schema.financeTransactions)
        .where(eq(schema.financeTransactions.txType, "expense"))
        .groupBy(schema.financeTransactions.category),
      db
        .select({
          minDate: sql<string | null>`min(${schema.financeTransactions.occurredOn})::text`,
          maxDate: sql<string | null>`max(${schema.financeTransactions.occurredOn})::text`,
        })
        .from(schema.financeTransactions),
    ]);

    let incomeCents = 0;
    let expenseCents = 0;
    let txCount = 0;
    for (const row of aggTotals) {
      const amount = Number(row.totalCents ?? 0);
      txCount += Number(row.cnt ?? 0);
      if (row.txType === "income") incomeCents += amount;
      else if (row.txType === "expense") expenseCents += amount;
    }

    const minDate = minMaxRow[0]?.minDate ? toDateOnly(minMaxRow[0].minDate) : null;
    const maxDate = minMaxRow[0]?.maxDate ? toDateOnly(minMaxRow[0].maxDate) : null;
    const dayCount = minDate && maxDate ? diffDaysInclusive(minDate, maxDate) : 0;

    const monthBucket = new Map<string, { incomeCents: number; expenseCents: number }>();
    for (const row of monthlyRows) {
      const b = monthBucket.get(row.month) ?? { incomeCents: 0, expenseCents: 0 };
      const amt = Number(row.totalCents ?? 0);
      if (row.txType === "income") b.incomeCents += amt;
      else if (row.txType === "expense") b.expenseCents += amt;
      monthBucket.set(row.month, b);
    }

    const monthKeys =
      minDate && maxDate
        ? listMonthsBetween(minDate.slice(0, 7), maxDate.slice(0, 7))
        : listMonthsBetween(`${today.slice(0, 4)}-01`, `${today.slice(0, 4)}-12`);

    const trendPoints: FinanceTrendPoint[] = monthKeys.map((ym) => {
      const b = monthBucket.get(ym) ?? { incomeCents: 0, expenseCents: 0 };
      return {
        key: ym,
        label: ym.slice(2).replace("-", "/"),
        incomeCents: b.incomeCents,
        expenseCents: b.expenseCents,
        netCents: b.incomeCents - b.expenseCents,
        clickableMonth: ym,
      };
    });

    const expenseByCategory: FinanceCategoryBreakdown[] = catRows
      .map((row) => {
        const amountCents = Number(row.totalCents ?? 0);
        const pct = expenseCents > 0 ? Math.round((amountCents / expenseCents) * 100) : 0;
        return {
          category: row.category,
          amountCents,
          budgetCents: null,
          pct,
        };
      })
      .sort((a, b) => b.amountCents - a.amountCents);

    const activeYear = Number((maxDate ?? today).slice(0, 4));
    return {
      periodKey: today.slice(0, 7),
      year: activeYear,
      rangeMode: "all",
      startDate: minDate,
      endDate: maxDate,
      rangeLabel: minDate && maxDate ? `全部（${minDate} ~ ${maxDate}）` : "全部时间",
      dayCount,
      txCount,
      monthIncomeCents: incomeCents,
      monthExpenseCents: expenseCents,
      monthNetCents: incomeCents - expenseCents,
      yearIncomeCents: incomeCents,
      yearExpenseCents: expenseCents,
      yearNetCents: incomeCents - expenseCents,
      totalBudgetCents: null,
      expenseByCategory,
      monthlyTrend: [],
      trendGranularity: "month",
      trendPoints,
    };
  }

  if (hasCustomDates) {
    let startDate = options.startDate!;
    let endDate = options.endDate!;
    if (startDate > endDate) [startDate, endDate] = [endDate, startDate];

    const dayCount = diffDaysInclusive(startDate, endDate);
    const useDailyTrend = dayCount <= 45;

    const [aggTotals, trendRows, catRows] = await Promise.all([
      db
        .select({
          txType: schema.financeTransactions.txType,
          totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(schema.financeTransactions)
        .where(
          and(
            gte(schema.financeTransactions.occurredOn, startDate),
            lte(schema.financeTransactions.occurredOn, endDate),
          ),
        )
        .groupBy(schema.financeTransactions.txType),
      useDailyTrend
        ? db
            .select({
              bucket: sql<string>`${schema.financeTransactions.occurredOn}::text`,
              txType: schema.financeTransactions.txType,
              totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
            })
            .from(schema.financeTransactions)
            .where(
              and(
                gte(schema.financeTransactions.occurredOn, startDate),
                lte(schema.financeTransactions.occurredOn, endDate),
                ne(schema.financeTransactions.txType, "transfer"),
              ),
            )
            .groupBy(
              sql`${schema.financeTransactions.occurredOn}::text`,
              schema.financeTransactions.txType,
            )
        : db
            .select({
              bucket: sql<string>`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
              txType: schema.financeTransactions.txType,
              totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
            })
            .from(schema.financeTransactions)
            .where(
              and(
                gte(schema.financeTransactions.occurredOn, startDate),
                lte(schema.financeTransactions.occurredOn, endDate),
                ne(schema.financeTransactions.txType, "transfer"),
              ),
            )
            .groupBy(
              sql`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
              schema.financeTransactions.txType,
            ),
      db
        .select({
          category: schema.financeTransactions.category,
          totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
        })
        .from(schema.financeTransactions)
        .where(
          and(
            gte(schema.financeTransactions.occurredOn, startDate),
            lte(schema.financeTransactions.occurredOn, endDate),
            eq(schema.financeTransactions.txType, "expense"),
          ),
        )
        .groupBy(schema.financeTransactions.category),
    ]);

    let incomeCents = 0;
    let expenseCents = 0;
    let txCount = 0;
    for (const row of aggTotals) {
      const amount = Number(row.totalCents ?? 0);
      txCount += Number(row.cnt ?? 0);
      if (row.txType === "income") incomeCents += amount;
      else if (row.txType === "expense") expenseCents += amount;
    }

    const bucketMap = new Map<string, { incomeCents: number; expenseCents: number }>();
    for (const row of trendRows) {
      const key = useDailyTrend ? toDateOnly(row.bucket) : row.bucket;
      const b = bucketMap.get(key) ?? { incomeCents: 0, expenseCents: 0 };
      const amt = Number(row.totalCents ?? 0);
      if (row.txType === "income") b.incomeCents += amt;
      else if (row.txType === "expense") b.expenseCents += amt;
      bucketMap.set(key, b);
    }

    const trendPoints: FinanceTrendPoint[] = [];
    if (useDailyTrend) {
      for (let i = 0; i < dayCount; i += 1) {
        const ymd = addDaysYmd(startDate, i);
        const b = bucketMap.get(ymd) ?? { incomeCents: 0, expenseCents: 0 };
        trendPoints.push({
          key: ymd,
          label: `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`,
          incomeCents: b.incomeCents,
          expenseCents: b.expenseCents,
          netCents: b.incomeCents - b.expenseCents,
        });
      }
    } else {
      for (const ym of listMonthsBetween(startDate.slice(0, 7), endDate.slice(0, 7))) {
        const b = bucketMap.get(ym) ?? { incomeCents: 0, expenseCents: 0 };
        trendPoints.push({
          key: ym,
          label: ym.slice(2).replace("-", "/"),
          incomeCents: b.incomeCents,
          expenseCents: b.expenseCents,
          netCents: b.incomeCents - b.expenseCents,
          clickableMonth: ym,
        });
      }
    }

    const expenseByCategory: FinanceCategoryBreakdown[] = catRows
      .map((row) => {
        const amountCents = Number(row.totalCents ?? 0);
        const pct = expenseCents > 0 ? Math.round((amountCents / expenseCents) * 100) : 0;
        return {
          category: row.category,
          amountCents,
          budgetCents: null,
          pct,
        };
      })
      .sort((a, b) => b.amountCents - a.amountCents);

    return {
      periodKey: endDate.slice(0, 7),
      year: Number(endDate.slice(0, 4)),
      rangeMode: "custom",
      startDate,
      endDate,
      rangeLabel: `${startDate} ~ ${endDate}`,
      dayCount,
      txCount,
      monthIncomeCents: incomeCents,
      monthExpenseCents: expenseCents,
      monthNetCents: incomeCents - expenseCents,
      yearIncomeCents: incomeCents,
      yearExpenseCents: expenseCents,
      yearNetCents: incomeCents - expenseCents,
      totalBudgetCents: null,
      expenseByCategory,
      monthlyTrend: [],
      trendGranularity: useDailyTrend ? "day" : "month",
      trendPoints,
    };
  }

  // Single-month mode (default & 100% compatible with getFinanceSummary)
  const normalizedMonth =
    options.month && /^\d{4}-\d{2}$/.test(options.month)
      ? options.month
      : today.slice(0, 7);
  const year = Number(normalizedMonth.slice(0, 4));
  const monthNum = Number(normalizedMonth.slice(5, 7));
  const lastDayOfMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const monthStart = `${normalizedMonth}-01`;
  const monthEnd = `${normalizedMonth}-${pad2(lastDayOfMonth)}`;

  const [monthlyAggRows, monthCatRows, monthCountRows, budgets] = await Promise.all([
    db
      .select({
        month: sql<string>`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
        txType: schema.financeTransactions.txType,
        totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
      })
      .from(schema.financeTransactions)
      .where(
        and(
          gte(schema.financeTransactions.occurredOn, yearStart),
          lte(schema.financeTransactions.occurredOn, yearEnd),
          ne(schema.financeTransactions.txType, "transfer"),
        ),
      )
      .groupBy(
        sql`substr(${schema.financeTransactions.occurredOn}::text, 1, 7)`,
        schema.financeTransactions.txType,
      ),
    db
      .select({
        category: schema.financeTransactions.category,
        totalCents: sql<number>`coalesce(sum(${schema.financeTransactions.amountCents}), 0)::bigint`,
      })
      .from(schema.financeTransactions)
      .where(
        and(
          gte(schema.financeTransactions.occurredOn, monthStart),
          lte(schema.financeTransactions.occurredOn, monthEnd),
          eq(schema.financeTransactions.txType, "expense"),
        ),
      )
      .groupBy(schema.financeTransactions.category),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(schema.financeTransactions)
      .where(
        and(
          gte(schema.financeTransactions.occurredOn, monthStart),
          lte(schema.financeTransactions.occurredOn, monthEnd),
        ),
      ),
    preloadedBudgets ? Promise.resolve(preloadedBudgets) : listFinanceBudgets(normalizedMonth, db),
  ]);

  const budgetByCat = new Map<string, number>();
  let explicitTotalBudget: number | null = null;
  let sumCatBudgets = 0;

  for (const b of budgets) {
    if (b.category === "__all__") {
      explicitTotalBudget = b.limitCents;
    } else {
      budgetByCat.set(b.category, b.limitCents);
      sumCatBudgets += b.limitCents;
    }
  }

  const totalBudgetCents =
    explicitTotalBudget ?? (sumCatBudgets > 0 ? sumCatBudgets : null);

  let monthIncomeCents = 0;
  let monthExpenseCents = 0;
  let yearIncomeCents = 0;
  let yearExpenseCents = 0;

  const monthlyAcc: FinanceMonthlyTrendItem[] = Array.from({ length: 12 }, (_, idx) => ({
    month: `${year}-${pad2(idx + 1)}`,
    incomeCents: 0,
    expenseCents: 0,
    netCents: 0,
  }));

  for (const row of monthlyAggRows) {
    const amount = Number(row.totalCents ?? 0);
    const monIdx = Number(row.month.slice(5, 7)) - 1;
    if (row.txType === "income") {
      yearIncomeCents += amount;
      if (row.month === normalizedMonth) monthIncomeCents += amount;
      if (monIdx >= 0 && monIdx < 12) monthlyAcc[monIdx]!.incomeCents += amount;
    } else if (row.txType === "expense") {
      yearExpenseCents += amount;
      if (row.month === normalizedMonth) monthExpenseCents += amount;
      if (monIdx >= 0 && monIdx < 12) monthlyAcc[monIdx]!.expenseCents += amount;
    }
  }

  for (const m of monthlyAcc) {
    m.netCents = m.incomeCents - m.expenseCents;
  }

  const monthExpenseMap = new Map<string, number>();
  for (const row of monthCatRows) {
    monthExpenseMap.set(row.category, Number(row.totalCents ?? 0));
  }

  const allCats = new Set([...monthExpenseMap.keys(), ...budgetByCat.keys()]);
  const expenseByCategory: FinanceCategoryBreakdown[] = [...allCats]
    .map((category) => {
      const amountCents = monthExpenseMap.get(category) ?? 0;
      const budgetCents = budgetByCat.get(category) ?? null;
      const pct =
        monthExpenseCents > 0 ? Math.round((amountCents / monthExpenseCents) * 100) : 0;
      return { category, amountCents, budgetCents, pct };
    })
    .sort((a, b) => b.amountCents - a.amountCents);

  const trendPoints: FinanceTrendPoint[] = monthlyAcc.map((item) => ({
    key: item.month,
    label: `${Number(item.month.slice(5))}月`,
    incomeCents: item.incomeCents,
    expenseCents: item.expenseCents,
    netCents: item.netCents,
    clickableMonth: item.month,
  }));

  return {
    periodKey: normalizedMonth,
    year,
    rangeMode: "month",
    startDate: monthStart,
    endDate: monthEnd,
    rangeLabel: normalizedMonth,
    dayCount: lastDayOfMonth,
    txCount: Number(monthCountRows[0]?.cnt ?? 0),
    monthIncomeCents,
    monthExpenseCents,
    monthNetCents: monthIncomeCents - monthExpenseCents,
    yearIncomeCents,
    yearExpenseCents,
    yearNetCents: yearIncomeCents - yearExpenseCents,
    totalBudgetCents,
    expenseByCategory,
    monthlyTrend: monthlyAcc,
    trendGranularity: "month",
    trendPoints,
  };
}
