import type { Metadata } from "next";
import { FinanceWorkspace } from "@/features/finance/finance-workspace";
import { serializeFinanceBudget, serializeFinanceTx } from "@/features/finance/types";
import {
  getFinanceSummary,
  listFinanceBudgets,
  listFinanceTransactions,
} from "@/lib/finance";
import { todayISO } from "@/lib/utils";

export const metadata: Metadata = { title: "财务账户" };
export const dynamic = "force-dynamic";

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const params = await searchParams;
  const todayYmd = todayISO();
  const month =
    params.month && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : todayYmd.slice(0, 7);

  const [txs, budgets] = await Promise.all([
    listFinanceTransactions({ month }),
    listFinanceBudgets(month),
  ]);
  const summary = await getFinanceSummary(month, undefined, budgets);

  return (
    <FinanceWorkspace
      initialMonth={month}
      todayYmd={todayYmd}
      initialTransactions={txs.map(serializeFinanceTx)}
      initialSummary={summary}
      initialBudgets={budgets.map(serializeFinanceBudget)}
    />
  );
}
