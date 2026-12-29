import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { buildCategoryMappingKey, DEFAULT_FINANCE_CONFIG } from "./finance-config";
import {
  applyImportMappingsToConfig,
  getFinanceConfigWithUsage,
  getFinanceSummary,
  getFinanceSummaryByRange,
  importFinanceCsvRows,
  listFinanceTransactions,
  mutateFinanceConfig,
  parseFinanceCsv,
  parseFinanceXlsx,
  upsertFinanceBudget,
} from "./finance";
import { saveFinanceConfig } from "./settings";
import { buildTestZipBuffer } from "./xlsx.test";

function buildMinimalXlsx(rows: string[][]): Buffer {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const rowXml = rows
    .map((cells, rIdx) => {
      const cellXml = cells
        .map(
          (val, cIdx) =>
            `<c r="${String.fromCharCode(65 + cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${esc(val)}</t></is></c>`,
        )
        .join("");
      return `<row r="${rIdx + 1}">${cellXml}</row>`;
    })
    .join("");

  return buildTestZipBuffer([
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      name: "xl/worksheets/sheet1.xml",
      content: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`,
    },
  ]);
}

describe("parseFinanceCsv & parseFinanceXlsx", () => {
  it("parses WeChat Pay CSV with preamble lines, yen symbols, and refunded skips", () => {
    const wechatCsv = [
      "微信支付账单明细,,,,,,,,,",
      "起始时间：[2026-12-01 00:00:00] 终止时间：[2026-12-26 23:59:59],,,,,,,,,",
      "----------------------微信支付账单明细列表--------------------,,,,,,,,,",
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注",
      "2026-12-26 12:10:00,商户消费,星巴克咖啡,拿铁咖啡,支出,¥35.00,零钱,支付成功,wx1001,m1001,/",
      "2026-12-25 18:00:00,转账,公司财务,报销款,收入,¥200.00,零钱,已存入零钱,wx1002,m1002,差旅报销",
      "2026-12-24 09:00:00,零钱通,零钱通,转入,/,¥500.00,银行卡,支付成功,wx1003,m1003,/",
      "2026-12-23 11:00:00,商户消费,某商家,商品,支出,¥99.00,零钱,已全额退款,wx1004,m1004,/",
    ].join("\n");

    const parsed = parseFinanceCsv(wechatCsv);
    expect(parsed.source).toBe("wechat_csv");
    expect(parsed.fileFormat).toBe("csv");
    expect(parsed.skippedCount).toBe(1);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toMatchObject({
      txType: "expense",
      amountCents: 3500,
      category: "餐饮",
      occurredOn: "2026-12-26",
      source: "wechat_csv",
    });
    expect(parsed.rows[1]).toMatchObject({
      txType: "income",
      amountCents: 20000,
      category: "报销退款",
    });
    expect(parsed.rows[2]?.txType).toBe("transfer");
  });

  it("parses WeChat XLSX and deduplicates against equivalent CSV rows via shared importHash", () => {
    const headers = [
      "交易时间",
      "交易类型",
      "交易对方",
      "商品",
      "收/支",
      "金额(元)",
      "支付方式",
      "当前状态",
      "交易单号",
      "商户单号",
      "备注",
    ];
    const dataRow = [
      "2026-12-26 12:10:00",
      "商户消费",
      "星巴克咖啡",
      "拿铁咖啡",
      "支出",
      "¥35.00",
      "零钱",
      "支付成功",
      "wx_same_1",
      "m1",
      "/",
    ];
    const xlsxBuf = buildMinimalXlsx([["微信支付账单明细"], headers, dataRow]);
    const xlsxParsed = parseFinanceXlsx(xlsxBuf);
    const csvParsed = parseFinanceCsv(
      ["微信支付账单明细", headers.join(","), dataRow.join(",")].join("\n"),
    );

    expect(xlsxParsed.source).toBe("wechat_xlsx");
    expect(xlsxParsed.fileFormat).toBe("xlsx");
    expect(xlsxParsed.rows).toHaveLength(1);
    expect(xlsxParsed.rows[0]?.importHash).toBe(csvParsed.rows[0]?.importHash);
  });

  it("detects unmatched external categories & accounts and applies overrides + remembered mappings", () => {
    const csv = [
      "支付宝交易明细",
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-12-20 08:30:00,服饰装扮,优衣库,u@ali,冬装外套,支出,299.00,花呗,交易成功,ali_u1,s1,",
      "2026-12-21 10:00:00,群收款,老王,w@ali,聚餐AA,收入,80.00,余额宝,交易成功,ali_u2,s2,",
    ].join("\n");

    const preview = parseFinanceCsv(csv, { config: DEFAULT_FINANCE_CONFIG });
    expect(preview.unmatchedCategories).toEqual([
      {
        key: buildCategoryMappingKey("expense", "服饰装扮"),
        txType: "expense",
        rawCategory: "服饰装扮",
        count: 1,
        suggestedCategory: "其他",
      },
      {
        key: buildCategoryMappingKey("income", "群收款"),
        txType: "income",
        rawCategory: "群收款",
        count: 1,
        suggestedCategory: "其他收入",
      },
    ]);
    expect(preview.unmatchedAccounts.map((a) => a.rawAccount)).toEqual(["花呗", "余额宝"]);

    const categoryOverrides = {
      [buildCategoryMappingKey("expense", "服饰装扮")]: {
        mode: "map" as const,
        target: "日用购物",
      },
      [buildCategoryMappingKey("income", "群收款")]: {
        mode: "create" as const,
      },
    };
    const accountOverrides = {
      花呗: { mode: "create" as const },
      余额宝: { mode: "map" as const, target: "支付宝" },
    };

    const nextConfig = applyImportMappingsToConfig(
      DEFAULT_FINANCE_CONFIG,
      categoryOverrides,
      accountOverrides,
      true,
    );
    expect(nextConfig.categories.income).toContain("群收款");
    expect(nextConfig.accounts).toContain("花呗");

    // Second import using updated config (without overrides) automatically resolves via remembered rules
    const second = parseFinanceCsv(csv, { config: nextConfig });
    expect(second.unmatchedCategories).toEqual([]);
    expect(second.unmatchedAccounts).toEqual([]);
    expect(second.rows[0]).toMatchObject({ category: "日用购物", accountName: "花呗" });
    expect(second.rows[1]).toMatchObject({ category: "群收款", accountName: "支付宝" });
  });
});

describe("finance database integration", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  it("deduplicates repeated CSV imports and summarizes budgets & custom date ranges", async () => {
    const csv = [
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注",
      "2026-12-26 12:10:00,商户消费,瑞幸咖啡,美式,支出,¥18.50,零钱,支付成功,wx9001,m9001,/",
      "2026-11-10 09:00:00,工资,科技公司,薪资,收入,¥15000.00,银行卡,已存入,wx9002,m9002,/",
    ].join("\n");

    const parsed = parseFinanceCsv(csv);
    const first = await importFinanceCsvRows(parsed.rows, db);
    expect(first).toEqual({ imported: 2, duplicates: 0 });

    const second = await importFinanceCsvRows(parsed.rows, db);
    expect(second).toEqual({ imported: 0, duplicates: 2 });

    await upsertFinanceBudget(
      { periodKey: "2026-12", category: "__all__", limitCents: 300000 },
      db,
    );
    await upsertFinanceBudget(
      { periodKey: "2026-12", category: "餐饮", limitCents: 100000 },
      db,
    );

    const decList = await listFinanceTransactions({ month: "2026-12" }, db);
    expect(decList).toHaveLength(1);
    expect(decList[0]?.amountCents).toBe(1850);

    const summary = await getFinanceSummary("2026-12", db);
    expect(summary.monthExpenseCents).toBe(1850);
    expect(summary.monthIncomeCents).toBe(0);
    expect(summary.yearIncomeCents).toBe(1500000);
    expect(summary.yearNetCents).toBe(1500000 - 1850);
    expect(summary.totalBudgetCents).toBe(300000);
    expect(summary.trendGranularity).toBe("month");
    expect(summary.expenseByCategory[0]).toMatchObject({
      category: "餐饮",
      amountCents: 1850,
      budgetCents: 100000,
    });
    expect(summary.monthlyTrend).toHaveLength(12);
    expect(summary.monthlyTrend[10]?.incomeCents).toBe(1500000); // Nov
    expect(summary.monthlyTrend[11]?.expenseCents).toBe(1850); // Dec

    // Short custom date range (<= 45 days) -> daily trend
    const shortRange = await getFinanceSummaryByRange(
      { startDate: "2026-12-20", endDate: "2026-12-29" },
      db,
    );
    expect(shortRange.rangeMode).toBe("custom");
    expect(shortRange.trendGranularity).toBe("day");
    expect(shortRange.dayCount).toBe(10);
    expect(shortRange.trendPoints).toHaveLength(10);
    expect(shortRange.monthExpenseCents).toBe(1850);
    expect(shortRange.totalBudgetCents).toBeNull();

    // Long custom date range (> 45 days) -> monthly trend across span
    const longRange = await getFinanceSummaryByRange(
      { startDate: "2026-11-01", endDate: "2026-12-31" },
      db,
    );
    expect(longRange.trendGranularity).toBe("month");
    expect(longRange.trendPoints.map((p) => p.key)).toEqual(["2026-11", "2026-12"]);
    expect(longRange.monthIncomeCents).toBe(1500000);
    expect(longRange.monthExpenseCents).toBe(1850);

    // All-time range
    const allRange = await getFinanceSummaryByRange({ all: true }, db);
    expect(allRange.rangeMode).toBe("all");
    expect(allRange.monthIncomeCents).toBe(1500000);
    expect(allRange.monthExpenseCents).toBe(1850);
  });

  it("supports custom finance config mutations with atomic transaction & budget migration", async () => {
    await saveFinanceConfig(DEFAULT_FINANCE_CONFIG, db);

    await db.insert(schema.financeTransactions).values([
      {
        txType: "expense",
        amountCents: 2500,
        category: "自定美食",
        accountName: "招行卡",
        occurredOn: "2026-08-15",
        occurredAt: new Date("2026-08-15T12:00:00+08:00"),
        source: "manual",
      },
      {
        txType: "expense",
        amountCents: 1500,
        category: "餐饮",
        accountName: "微信支付",
        occurredOn: "2026-08-16",
        occurredAt: new Date("2026-08-16T12:00:00+08:00"),
        source: "manual",
      },
    ]);

    // Existing unmanaged account/category reported cleanly
    const initialBundle = await getFinanceConfigWithUsage(db);
    expect(initialBundle.unmanagedAccounts.some((u) => u.name === "招行卡")).toBe(true);
    expect(initialBundle.unmanagedCategories.expense.some((u) => u.name === "自定美食")).toBe(
      true,
    );

    // Add & rename account -> historical transaction moves along
    await mutateFinanceConfig({ action: "addAccount", name: "招行卡" }, db);
    await mutateFinanceConfig({ action: "renameAccount", from: "招行卡", to: "招商储蓄卡" }, db);
    const afterRename = await listFinanceTransactions(
      { month: "2026-08", accountName: "招商储蓄卡" },
      db,
    );
    expect(afterRename).toHaveLength(1);

    // Delete account & migrate to 银行卡
    const afterDeleteAcc = await mutateFinanceConfig(
      { action: "deleteAccount", name: "招商储蓄卡", migrateTo: "银行卡" },
      db,
    );
    expect(afterDeleteAcc.config.accounts).not.toContain("招商储蓄卡");
    const migratedAccTxs = await listFinanceTransactions(
      { month: "2026-08", accountName: "银行卡" },
      db,
    );
    expect(migratedAccTxs).toHaveLength(1);

    // Category budget merge on deleteCategory without unique index collision
    await mutateFinanceConfig({ action: "addCategory", txType: "expense", name: "自定美食" }, db);
    await upsertFinanceBudget(
      { periodKey: "2026-08", category: "自定美食", limitCents: 40000 },
      db,
    );
    await upsertFinanceBudget(
      { periodKey: "2026-08", category: "餐饮", limitCents: 60000 },
      db,
    );

    const afterDeleteCat = await mutateFinanceConfig(
      { action: "deleteCategory", txType: "expense", name: "自定美食", migrateTo: "餐饮" },
      db,
    );
    expect(afterDeleteCat.config.categories.expense).not.toContain("自定美食");

    const augSummary = await getFinanceSummary("2026-08", db);
    expect(augSummary.expenseByCategory.find((c) => c.category === "餐饮")).toMatchObject({
      amountCents: 4000,
      budgetCents: 100000,
    });
  });

  it("deduplicates overlapping CSVs without order IDs, preserves Alipay refunds, and upserts budgets atomically", async () => {
    const csvA = [
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,备注",
      "2026-10-10 12:00:00,商户消费,瑞幸咖啡,生椰拿铁,支出,¥18.00,零钱,支付成功,/",
    ].join("\n");
    const csvB = [
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,备注",
      "2026-10-11 09:00:00,商户消费,全家便利店,三明治,支出,¥12.00,零钱,支付成功,/",
      "2026-10-10 12:00:00,商户消费,瑞幸咖啡,生椰拿铁,支出,¥18.00,零钱,支付成功,/",
    ].join("\n");

    expect(await importFinanceCsvRows(parseFinanceCsv(csvA).rows, db)).toEqual({
      imported: 1,
      duplicates: 0,
    });
    expect(await importFinanceCsvRows(parseFinanceCsv(csvB).rows, db)).toEqual({
      imported: 1,
      duplicates: 1,
    });

    const refundCsv = [
      "支付宝交易明细",
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-09-20 10:00:00,日用百货,某店,a@b,外套,支出,200.00,花呗,交易成功,ali_r1,m1,",
      "2026-09-21 15:00:00,退款,某店,a@b,退款-外套,收入,200.00,花呗,退款成功,ali_r2,m2,",
    ].join("\n");
    const parsedRefund = parseFinanceCsv(refundCsv);
    expect(parsedRefund.skippedCount).toBe(0);
    expect(parsedRefund.rows).toHaveLength(2);
    expect(await importFinanceCsvRows(parsedRefund.rows, db)).toEqual({
      imported: 2,
      duplicates: 0,
    });

    const sepSummary = await getFinanceSummary("2026-09", db);
    expect(sepSummary.monthExpenseCents).toBe(20000);
    expect(sepSummary.monthIncomeCents).toBe(20000);
    expect(sepSummary.monthNetCents).toBe(0);

    const b1 = await upsertFinanceBudget(
      { periodKey: "2026-09", category: "日用购物", limitCents: 50000 },
      db,
    );
    const b2 = await upsertFinanceBudget(
      { periodKey: "2026-09", category: "日用购物", limitCents: 80000 },
      db,
    );
    expect(b2?.id).toBe(b1?.id);
    expect(b2?.limitCents).toBe(80000);
  });
});
