import { ExpenseRepository } from "@/repositories/expense.repository";
import { OrderRepository } from "@/repositories/order.repository";
import { OrderFinancials, PeriodFinancials } from "@/types/financial.types";
import { ExpenseType } from "@prisma-client";
import { getSettings } from "@/services/settings/settings.service";
import {
  OrderMoneyFields,
  failedDeliveryCost,
  orderGrossRevenue,
  orderProductCost,
  orderTotalCost,
} from "@/lib/order-financials";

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
   * ✅ SINGLE SOURCE OF TRUTH for order calculations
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
   * ✅ SINGLE SOURCE OF TRUTH for period calculations
   */
  async calculatePeriodFinancials(
    startDate: Date,
    endDate: Date
  ): Promise<PeriodFinancials> {
    // Orders delivered in the period (by delivery date)
    const orders = await this.orderRepo.findDeliveredInPeriod(
      startDate,
      endDate
    );

    // Aggregate order financials using consistent calculator
    const orderTotals = orders.reduce(
      (acc, order) => {
        const calc = this.calculateOrderFinancials(order);
        return {
          revenue: acc.revenue + calc.revenue,
          cogs: acc.cogs + calc.cogs,
          grossProfit: acc.grossProfit + calc.grossProfit,
        };
      },
      { revenue: 0, cogs: 0, grossProfit: 0 }
    );

    // Parcels that came back cost money even though they earned nothing.
    const failed = await this.orderRepo.findFailedInPeriod(startDate, endDate);
    const failedDeliveryCosts = failed.reduce((sum, o) => sum + failedDeliveryCost(o), 0);
    orderTotals.grossProfit -= failedDeliveryCosts;

    // Expenses booked to the months of this period (NOT including shipping/additional from orders)
    const expenses = await this.expenseRepo.findInPeriod(startDate, endDate, await this.getTimeZone());

    const marketingExpenses = expenses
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

    return {
      totalRevenue: orderTotals.revenue,
      totalCOGS: orderTotals.cogs,
      failedDeliveryCosts,
      failedDeliveryCount: failed.length,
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
      orderCount: orders.length,
      averageOrderValue:
        orders.length > 0 ? orderTotals.revenue / orders.length : 0,
    };
  }
}

// Export singleton instance
export const financialCalculator = new FinancialCalculatorService(
  new OrderRepository(),
  new ExpenseRepository()
);
