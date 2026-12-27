import { createHash } from "node:crypto";
import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { FinanceBudget, FinanceTransaction, FinanceTxType } from "@/db/schema";
import { parseCsv } from "@/lib/csv";
import { toDateOnly, todayISO } from "@/lib/utils";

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
  source: "wechat_csv" | "alipay_csv";
  importHash: string;
}

export interface FinanceCsvParseResult {
  source: "wechat_csv" | "alipay_csv";
  rows: ParsedFinanceCsvRow[];
  skippedCount: number;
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

export interface FinanceSummaryResult {
  periodKey: string;
  year: number;
  monthIncomeCents: number;
  monthExpenseCents: number;
  monthNetCents: number;
  yearIncomeCents: number;
  yearExpenseCents: number;
  yearNetCents: number;
  totalBudgetCents: number | null;
  expenseByCategory: FinanceCategoryBreakdown[];
  monthlyTrend: FinanceMonthlyTrendItem[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function monthBounds(periodKey: string): { startDate: string; endDate: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(periodKey.trim());
  if (!m) {
    const today = todayISO();
    const ym = today.slice(0, 7);
    return monthBounds(ym);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${year}-${pad2(month)}-01`,
    endDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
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

export function inferFinanceCategory(
  txType: FinanceTxType,
  counterparty: string,
  product: string,
  rawCategory: string,
): string {
  const hay = `${counterparty} ${product} ${rawCategory}`.toLowerCase();

  if (txType === "income") {
    if (/工资|薪资|薪酬|奖金|绩效|年终/.test(hay)) return "工资奖金";
    if (/理财|利息|分红|基金|股票|收益|余额宝/.test(hay)) return "理财收益";
    if (/兼职|稿费|外快|咨询|副业/.test(hay)) return "副业兼职";
    if (/退款|返现|报销|红包/.test(hay)) return "报销退款";
    return rawCategory && rawCategory !== "/" ? rawCategory : "其他收入";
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

  const cleaned = rawCategory.replace(/^\/+|\/+$/g, "").trim();
  if (cleaned && !/^(其他|商户消费|扫二维码付款|转账|普通交易)$/.test(cleaned)) {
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

export function parseFinanceCsv(text: string): FinanceCsvParseResult {
  const normalizedText = text.replace(/^\uFEFF/, "");
  const matrix = parseCsv(normalizedText);

  const headerIndex = matrix.findIndex((row) => {
    const cells = row.map((c) => c.trim());
    const hasTime = cells.some((c) => c.includes("交易时间") || c.includes("交易创建时间"));
    const hasAmount = cells.some((c) => c.includes("金额"));
    return hasTime && hasAmount;
  });

  if (headerIndex === -1) {
    throw new Error("未能识别 CSV 表头，请确认文件为微信支付或支付宝导出的标准账单 CSV");
  }

  const headers = matrix[headerIndex]!.map((c) => c.trim());
  const topMeta = matrix
    .slice(0, headerIndex)
    .flat()
    .join(" ");

  const isWechat =
    /微信/.test(topMeta) ||
    headers.some((h) => h === "金额(元)" || h === "当前状态" || h === "支付方式");
  const source: "wechat_csv" | "alipay_csv" = isWechat ? "wechat_csv" : "alipay_csv";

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
    throw new Error("CSV 缺少交易时间或金额列");
  }

  const rows: ParsedFinanceCsvRow[] = [];
  let skippedCount = 0;
  const fallbackOccurrences = new Map<string, number>();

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

    const category =
      txType === "income" && /退款/.test(status)
        ? "报销退款"
        : inferFinanceCategory(txType, counterparty, product, rawCategory);
    const accountName =
      accountRaw && accountRaw !== "/"
        ? accountRaw.slice(0, 50)
        : source === "wechat_csv"
          ? "微信支付"
          : "支付宝";

    const noteParts = [
      product && product !== "/" ? product : "",
      extraNote && extraNote !== "/" ? extraNote : "",
    ].filter(Boolean);

    let dedupToken = orderId;
    if (!dedupToken) {
      const baseKey = [
        source,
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
      source,
      dedupToken,
      ts.occurredOn,
      txType,
      String(amountCents),
      counterparty,
      product,
    ].join("|");

    const importHash = createHash("sha256").update(fingerprint).digest("hex");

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
    });
  }

  return { source, rows, skippedCount };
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
  const toInsert = rows.filter((row) => {
    if (existingHashes.has(row.importHash) || seenInBatch.has(row.importHash)) {
      return false;
    }
    seenInBatch.add(row.importHash);
    return true;
  });

  let imported = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const chunk = toInsert.slice(i, i + 200);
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

export async function listFinanceTransactions(
  filters: {
    month?: string;
    txType?: FinanceTxType;
    category?: string;
    q?: string;
    limit?: number;
  } = {},
  dbArg?: DB,
): Promise<FinanceTransaction[]> {
  const db = dbArg ?? (await getDb());
  const conditions = [];

  if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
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

  return db
    .select()
    .from(schema.financeTransactions)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(
      desc(schema.financeTransactions.occurredOn),
      desc(schema.financeTransactions.occurredAt),
      desc(schema.financeTransactions.createdAt),
    )
    .limit(filters.limit ?? 500);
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
  const db = dbArg ?? (await getDb());
  const normalizedMonth = /^\d{4}-\d{2}$/.test(periodKey)
    ? periodKey
    : todayISO().slice(0, 7);
  const year = Number(normalizedMonth.slice(0, 4));
  const monthNum = Number(normalizedMonth.slice(5, 7));
  const lastDayOfMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const monthStart = `${normalizedMonth}-01`;
  const monthEnd = `${normalizedMonth}-${pad2(lastDayOfMonth)}`;

  const [monthlyAggRows, monthCatRows, budgets] = await Promise.all([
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

  const monthlyAcc = Array.from({ length: 12 }, (_, idx) => ({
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

  return {
    periodKey: normalizedMonth,
    year,
    monthIncomeCents,
    monthExpenseCents,
    monthNetCents: monthIncomeCents - monthExpenseCents,
    yearIncomeCents,
    yearExpenseCents,
    yearNetCents: yearIncomeCents - yearExpenseCents,
    totalBudgetCents,
    expenseByCategory,
    monthlyTrend: monthlyAcc,
  };
}
