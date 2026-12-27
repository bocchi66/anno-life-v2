import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import {
  getFinanceSummary,
  importFinanceCsvRows,
  listFinanceTransactions,
  parseFinanceCsv,
  upsertFinanceBudget,
} from "./finance";

describe("parseFinanceCsv", () => {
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

  it("parses Alipay CSV with trailing spaces and skips closed trades", () => {
    const alipayCsv = [
      "支付宝交易明细,,,,,,,,,",
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
      "2026-12-20 08:30:00 ,交通出行 ,上海地铁 ,sh@ali ,地铁乘车 ,支出 ,4.00 ,花呗 ,交易成功 ,ali2001 ,s2001 , ",
      "2026-12-19 20:00:00 ,日用百货 ,某店铺 ,shop@ali ,取消订单 ,不计收支 ,88.00 ,余额宝 ,交易关闭 ,ali2002 ,s2002 , ",
    ].join("\n");

    const parsed = parseFinanceCsv(alipayCsv);
    expect(parsed.source).toBe("alipay_csv");
    expect(parsed.skippedCount).toBe(1);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      txType: "expense",
      amountCents: 400,
      category: "交通",
      accountName: "花呗",
      occurredOn: "2026-12-20",
    });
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

  it("deduplicates repeated CSV imports and summarizes budgets & monthly trends", async () => {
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
    expect(summary.expenseByCategory[0]).toMatchObject({
      category: "餐饮",
      amountCents: 1850,
      budgetCents: 100000,
    });
    expect(summary.monthlyTrend).toHaveLength(12);
    expect(summary.monthlyTrend[10]?.incomeCents).toBe(1500000); // Nov
    expect(summary.monthlyTrend[11]?.expenseCents).toBe(1850); // Dec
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
