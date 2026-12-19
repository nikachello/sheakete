import { ExpenseRepository } from "@/repositories/expense.repository";
import { OrderRepository } from "@/repositories/order.repository";
import { OrderFinancials, PeriodFinancials, ProductResult } from "@/types/financial.types";
import { ExpenseType } from "@prisma-client";
import { getSettings } from "@/services/settings/settings.service";
import { proratedAmount } from "@/lib/expense-proration";
import { monthBoundsInZone } from "@/lib/time";
import {
  OrderMoneyFields,
  failedDeliveryCost,
  orderGrossRevenue,
  orderProductCost,
  orderTotalCost,
} from "@/lib/order-financials";

/** Reference of the marketing expense the Meta sync keeps per month. */
const AUTO_AD_EXPENSE = "meta-ads:";

export interface PeriodOptions {
  /**
   * For periods that are not whole months: take the matching share of each
   * month's expenses (10 days of a 30-day month carry a third of the rent).
   */
  prorate?: boolean;
  /**
   * Ad spend of exactly these days from the Meta sync. When given it replaces
   * the monthly ad expense the sync books, so a week shows that week's ads.
   */
  adSpend?: number | null;
}

export class FinancialCalculatorService {
  constructor(
    private orderRepo: OrderRepository,
    private expenseRepo: ExpenseRepository,
    /** Injected so the calculator stays testable without a database. */
    private getTurnoverTaxRate: () => Promise<number> = async () =>
      (await getSettings()).turnoverTaxRate,
    private getTimeZone: () => Promise<string> = async () => (await getSettings()).timeZone
  ) {}

  /**
   * Calculate financials for a single order
   * SINGLE SOURCE OF TRUTH for order calculations
   */
  calculateOrderFinancials(order: OrderMoneyFields): OrderFinancials {
    const revenue = orderGrossRevenue(order);
    const cogs = orderTotalCost(order);
    const grossProfit = revenue - cogs;

    return {
      revenue,
      cogs,
      productCost: orderProductCost(order),
      shippingFee: order.shippingFee,
      additionalCosts: order.additionalCosts,
      grossProfit,
      grossMargin: revenue > 0 ? (grossProfit / revenue) * 100 : 0,
    };
  }

  /**
   * Calculate period financials
   * SINGLE SOURCE OF TRUTH for period calculations
   */
  async calculatePeriodFinancials(
    startDate: Date,
    endDate: Date,
    options: PeriodOptions = {}
  ): Promise<PeriodFinancials> {
    // Orders delivered in the period (by delivery date)
    const orders = await this.orderRepo.findDeliveredInPeriod(
      startDate,
      endDate
    );

    // Aggregate order financials using consistent calculator
    const orderTotals = { revenue: 0, cogs: 0, grossProfit: 0, productCosts: 0, deliveryCosts: 0, extraCosts: 0 };
    const byProduct = new Map<string, ProductResult>();
    const productLine = (o: { productId?: string | null; productTitle?: string | null }) => {
      const key = o.productId ?? o.productTitle ?? "—";
      if (!byProduct.has(key)) {
        byProduct.set(key, {
          productId: o.productId ?? null, title: o.productTitle ?? "—",
          delivered: 0, failed: 0, units: 0, revenue: 0, productCost: 0, deliveryCosts: 0, failedCosts: 0, profit: 0,
        });
      }
      return byProduct.get(key)!;
    };

    for (const order of orders) {
      const calc = this.calculateOrderFinancials(order);
      orderTotals.revenue += calc.revenue;
      orderTotals.cogs += calc.cogs;
      orderTotals.grossProfit += calc.grossProfit;
      orderTotals.productCosts += calc.productCost;
      orderTotals.deliveryCosts += calc.shippingFee;
      orderTotals.extraCosts += calc.additionalCosts;

      const line = productLine(order as { productId?: string | null; productTitle?: string | null });
      line.delivered++;
      line.units += order.deliveredQuantity ?? order.quantity;
      line.revenue += calc.revenue;
      line.productCost += calc.productCost;
      line.deliveryCosts += calc.shippingFee + calc.additionalCosts;
    }

    // Parcels that came back cost money even though they earned nothing.
    const failed = await this.orderRepo.findFailedInPeriod(startDate, endDate);
    const failedDeliveryCosts = failed.reduce((sum, o) => sum + failedDeliveryCost(o), 0);
    orderTotals.grossProfit -= failedDeliveryCosts;
    for (const o of failed) {
      const line = productLine(o as { productId?: string | null; productTitle?: string | null });
      line.failed++;
      line.failedCosts += failedDeliveryCost(o);
    }
    const products = [...byProduct.values()]
      .map((p) => ({ ...p, profit: p.revenue - p.productCost - p.deliveryCosts - p.failedCosts }))
      .sort((a, b) => b.revenue - a.revenue);
    const refusedCount = failed.filter((o) => o.status === "REFUSED").length;
    const returnedCount = failed.length - refusedCount;
    const outcomes = orders.length + failed.length;

    // Expenses booked to the months of this period (NOT including shipping/additional from orders)
    const timeZone = await this.getTimeZone();
    const booked = await this.expenseRepo.findInPeriod(startDate, endDate, timeZone);
    const dailyAds = options.adSpend ?? null;
    const afterEnd = new Date(endDate.getTime() + 1);
    const expenses = booked
      .filter((e) => dailyAds == null || !e.reference?.startsWith(AUTO_AD_EXPENSE))
      .map((e) => {
        if (!options.prorate) return e;
        const month = monthBoundsInZone(e.year, e.month, timeZone);
        return { ...e, amount: proratedAmount({ amount: e.amount, monthStart: month.start, monthEnd: month.end }, startDate, afterEnd) };
      });

    const marketingExpenses = (dailyAds ?? 0) + expenses
      .filter((e) => !e.isVirtual && e.type === ExpenseType.MARKETING)
      .reduce((sum, e) => sum + e.amount, 0);

    // Turnover tax is accrued on the period's revenue. When it is tracked, TAX
    // expenses are payments of that accrual, so they are not counted again.
    const turnoverTaxRate = await this.getTurnoverTaxRate();
    const taxTracked = turnoverTaxRate > 0;
    const turnoverTax = taxTracked ? (orderTotals.revenue * turnoverTaxRate) / 100 : 0;

    const operatingExpenses = expenses
      .filter(
        (e) =>
          !e.isVirtual &&
          e.type !== ExpenseType.MARKETING &&
          !(taxTracked && e.type === ExpenseType.TAX)
      )
      .reduce((sum, e) => sum + e.amount, 0);

    const totalOpEx = marketingExpenses + operatingExpenses;
    const netProfit = orderTotals.grossProfit - totalOpEx - turnoverTax;
    // Profit each order leaves before ads pay for it (turnover tax is variable too).
    const profitBeforeAds = orderTotals.grossProfit - turnoverTax;
    const delivered = orders.length;

    return {
      totalRevenue: orderTotals.revenue,
      totalCOGS: orderTotals.cogs,
      productCosts: orderTotals.productCosts,
      deliveryCosts: orderTotals.deliveryCosts,
      extraCosts: orderTotals.extraCosts,
      failedDeliveryCosts,
      failedDeliveryCount: failed.length,
      refusedCount,
      returnedCount,
      deliveryRate: outcomes > 0 ? (delivered / outcomes) * 100 : null,
      grossProfit: orderTotals.grossProfit,
      grossMargin:
        orderTotals.revenue > 0
          ? (orderTotals.grossProfit / orderTotals.revenue) * 100
          : 0,
      marketingExpenses,
      operatingExpenses,
      totalOpEx,
      turnoverTax,
      turnoverTaxRate,
      netProfit,
      netMargin:
        orderTotals.revenue > 0 ? (netProfit / orderTotals.revenue) * 100 : 0,
      roas: marketingExpenses > 0 ? orderTotals.revenue / marketingExpenses : 0,
      breakEvenRoas: profitBeforeAds > 0 ? orderTotals.revenue / profitBeforeAds : null,
      profitPerAdLari: marketingExpenses > 0 ? profitBeforeAds / marketingExpenses : null,
      adCostPerDelivered: delivered > 0 ? marketingExpenses / delivered : null,
      netProfitPerDelivered: delivered > 0 ? netProfit / delivered : null,
      orderCount: delivered,
      averageOrderValue:
        delivered > 0 ? orderTotals.revenue / delivered : 0,
      products,
    };
  }
}

// Export singleton instance
export const financialCalculator = new FinancialCalculatorService(
  new OrderRepository(),
  new ExpenseRepository()
);
