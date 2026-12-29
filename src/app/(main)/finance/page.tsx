import type { Metadata } from "next";
import { FinanceWorkspace } from "@/features/finance/finance-workspace";
import { serializeFinanceBudget, serializeFinanceTx } from "@/features/finance/types";
import {
  getFinanceConfigWithUsage,
  getFinanceSummaryByRange,
  listFinanceBudgets,
  listFinanceTransactions,
} from "@/lib/finance";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "财务账户" };
export const dynamic = "force-dynamic";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const YM_RE = /^\d{4}-\d{2}$/;

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    startDate?: string;
    endDate?: string;
    range?: string;
  }>;
}) {
  const params = await searchParams;
  const todayYmd = todayISO();

  const isAll = params.range === "all";
  const hasCustomDates =
    Boolean(params.startDate && YMD_RE.test(params.startDate)) &&
    Boolean(params.endDate && YMD_RE.test(params.endDate));

  let startDate = hasCustomDates ? params.startDate! : "";
  let endDate = hasCustomDates ? params.endDate! : "";
  if (hasCustomDates && startDate > endDate) {
    [startDate, endDate] = [endDate, startDate];
  }

  const month =
    params.month && YM_RE.test(params.month) ? params.month : todayYmd.slice(0, 7);

  if (isAll) {
    const [txs, summary, configBundle] = await Promise.all([
      listFinanceTransactions({}),
      getFinanceSummaryByRange({ all: true }),
      getFinanceConfigWithUsage(),
    ]);

    return (
      <FinanceWorkspace
        initialMonth={month}
        initialRangeMode="all"
        initialStartDate=""
        initialEndDate=""
        todayYmd={todayYmd}
        initialTransactions={txs.map(serializeFinanceTx)}
        initialSummary={summary}
        initialBudgets={[]}
        initialConfigBundle={configBundle}
      />
    );
  }

  if (hasCustomDates) {
    const [txs, summary, configBundle] = await Promise.all([
      listFinanceTransactions({ startDate, endDate }),
      getFinanceSummaryByRange({ startDate, endDate }),
      getFinanceConfigWithUsage(),
    ]);

    return (
      <FinanceWorkspace
        initialMonth={endDate.slice(0, 7)}
        initialRangeMode="custom"
        initialStartDate={startDate}
        initialEndDate={endDate}
        todayYmd={todayYmd}
        initialTransactions={txs.map(serializeFinanceTx)}
        initialSummary={summary}
        initialBudgets={[]}
        initialConfigBundle={configBundle}
      />
    );
  }

  const [txs, budgets, configBundle] = await Promise.all([
    listFinanceTransactions({ month }),
    listFinanceBudgets(month),
    getFinanceConfigWithUsage(),
  ]);
  const summary = await getFinanceSummaryByRange({ month }, undefined, budgets);

  return (
    <FinanceWorkspace
      initialMonth={month}
      initialRangeMode="month"
      initialStartDate=""
      initialEndDate=""
      todayYmd={todayYmd}
      initialTransactions={txs.map(serializeFinanceTx)}
      initialSummary={summary}
      initialBudgets={budgets.map(serializeFinanceBudget)}
      initialConfigBundle={configBundle}
    />
  );
}
