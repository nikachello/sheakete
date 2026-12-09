"use server";

import { requireAdmin } from "@/lib/admin-auth";

import { bankReconciliation } from "@/services/financial/bank-reconciliation.service";
import { financialCalculator } from "@/services/financial/financial-calculator.service";
import { getSettings } from "@/services/settings/settings.service";
import { monthRangeInZone } from "@/lib/time";

export async function getFinancialsData() {
  try {
    await requireAdmin();
    // Calendar months in the shop's time zone (the server runs in UTC).
    const { timeZone } = await getSettings();
    const now = new Date();
    const thisMonth = monthRangeInZone(now, timeZone);
    const lastMonth = monthRangeInZone(now, timeZone, -1);
    const currentMonthStart = thisMonth.start;
    const currentMonthEnd = new Date(thisMonth.end.getTime() - 1);
    const previousMonthStart = lastMonth.start;
    const previousMonthEnd = new Date(lastMonth.end.getTime() - 1);

    const [current, previous, bankBalance, bankWithPending, reconciliation] = await Promise.all(
      [
        financialCalculator.calculatePeriodFinancials(
          currentMonthStart,
          currentMonthEnd
        ),
        financialCalculator.calculatePeriodFinancials(
          previousMonthStart,
          previousMonthEnd
        ),
        bankReconciliation.getCurrentBankBalance(),
        bankReconciliation.getBankBalanceWithPending(),
        bankReconciliation.reconcileBankBalance(),
      ]
    );

    return {
      success: true,
      data: {
        current,
        previous,
        bankBalance,
        bankWithPending,
        reconciliation,
      },
    };
  } catch (error) {
    console.error("Failed to get financials data:", error);
    return { success: false, error: "Failed to fetch financials" };
  }
}

export async function getCurrentBankBalance() {
  try {
    await requireAdmin();
    const balance = await bankReconciliation.getCurrentBankBalance();
    return { success: true, data: balance };
  } catch (error) {
    console.error("Failed to get bank balance:", error);
    return { success: false, error: "Failed to get balance" };
  }
}
