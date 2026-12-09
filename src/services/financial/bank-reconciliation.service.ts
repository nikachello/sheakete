import { prisma } from "@/lib/prisma";
import { BankReconciliation } from "@/types/financial.types";
import { BankTransactionType, FounderLoanType, Payer, SettlementDirection } from "@prisma-client";

export class BankReconciliationService {
  /**
   * Get current bank balance
   * ✅ FIXED: Uses only BankTransaction records
   */
  async getCurrentBankBalance(): Promise<number> {
    const [inflows, outflows] = await Promise.all([
      prisma.bankTransaction.aggregate({
        where: { type: BankTransactionType.IN },
        _sum: { amount: true },
      }),
      prisma.bankTransaction.aggregate({
        where: { type: BankTransactionType.OUT },
        _sum: { amount: true },
      }),
    ]);

    const totalIn = inflows._sum.amount || 0;
    const totalOut = outflows._sum.amount || 0;

    return totalIn - totalOut;
  }

  /**
   * Reconcile bank balance.
   * `calculated` comes from the bank ledger (BankTransaction); `expected` is
   * rebuilt independently from the source records (remittances, bank-paid
   * expenses, founder repayments). A discrepancy means a missing, duplicated
   * or orphaned bank transaction.
   */
  async reconcileBankBalance(): Promise<BankReconciliation> {
    const calculated = await this.getCurrentBankBalance();

    const [remittances, courierPayments, expenses, founderRepayments, refunds, purchasePayments] = await Promise.all([
      // Courier transfers to us, and our payments to couriers (their invoices).
      prisma.remittance.aggregate({ where: { direction: SettlementDirection.FROM_COURIER }, _sum: { totalAmount: true } }),
      prisma.remittance.aggregate({ where: { direction: SettlementDirection.TO_COURIER }, _sum: { totalAmount: true } }),
      prisma.expense.aggregate({
        where: { paidFromBank: true },
        _sum: { amount: true },
      }),
      prisma.founderLoanTransaction.aggregate({
        where: { type: FounderLoanType.COMPANY_REPAID_FOUNDER },
        _sum: { amount: true },
      }),
      // Customer refunds are recorded only as order-linked bank transactions
      // (returns before refunds were tracked have none), so they come from there.
      prisma.bankTransaction.aggregate({
        where: { type: BankTransactionType.OUT, orderId: { not: null } },
        _sum: { amount: true },
      }),
      // Stock bought from the company account.
      prisma.purchasePayment.aggregate({
        where: { payer: Payer.COMPANY },
        _sum: { amount: true },
      }),
    ]);

    const remittancesTotal = remittances._sum.totalAmount || 0;
    const courierPaymentsTotal = courierPayments._sum.totalAmount || 0;
    const expensesTotal = expenses._sum.amount || 0;
    const repaymentsTotal = founderRepayments._sum.amount || 0;
    const refundsTotal = refunds._sum.amount || 0;
    const purchasesTotal = purchasePayments._sum.amount || 0;

    const expected =
      remittancesTotal - courierPaymentsTotal - expensesTotal - repaymentsTotal - refundsTotal - purchasesTotal;
    const discrepancy = calculated - expected;

    return {
      calculated,
      expected,
      discrepancy,
      isBalanced: Math.abs(discrepancy) < 0.01,
      breakdown: {
        remittances: remittancesTotal,
        expenses: expensesTotal,
        founderRepayments: repaymentsTotal,
        customerRefunds: refundsTotal,
        purchasePayments: purchasesTotal,
        courierPayments: courierPaymentsTotal,
      },
    };
  }

  /**
   * Get bank balance with pending collections
   */
  async getBankBalanceWithPending() {
    const [currentBalance, pendingCollections] = await Promise.all([
      this.getCurrentBankBalance(),
      prisma.order.aggregate({
        where: {
          paymentStatus: "COLLECTED",
          remittanceId: null,
        },
        _sum: { actualPaidPrice: true },
      }),
    ]);

    const pending = pendingCollections._sum.actualPaidPrice || 0;

    return {
      actualBankBalance: currentBalance,
      pendingCollections: pending,
      totalIncludingPending: currentBalance + pending,
    };
  }
}

// Export singleton
export const bankReconciliation = new BankReconciliationService();
