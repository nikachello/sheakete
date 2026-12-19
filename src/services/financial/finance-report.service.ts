import { ExpenseType, OrderStatus, PurchaseStatus, type Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { monthRangeInZone, yearMonthInZone } from "@/lib/time";
import { orderGrossRevenue } from "@/lib/order-financials";
import { purchaseTotals } from "@/lib/purchases";
import { getSettings } from "@/services/settings/settings.service";
import { courierAccounts } from "@/services/couriers/settlement.service";
import { financialCalculator } from "./financial-calculator.service";
import { bankReconciliation } from "./bank-reconciliation.service";
import { founderLoanService } from "@/services/expenses/founder-loan.service";
import type { PeriodFinancials, ProductResult } from "@/types/financial.types";
import { attachAdSpend, dayInZone, type WithAds } from "@/lib/ad-spend";
import { adSpendForDays } from "@/services/ads/meta-ads.service";
import { INCOMING_LEADS, NOT_TEST } from "@/lib/test-leads";
import { getUnitEconomics, type UnitEconomics } from "./unit-economics.service";

export type { YearMonth } from "@/lib/months";
import { acquisitionCosts, cashPlan, type CashPlan } from "@/lib/cash-plan";
import { MIN_FORECAST_DAYS, comparisonWindow, distinctDays, monthIndex, projectMonthEnd, sinceFirstMonth, type YearMonth } from "@/lib/months";
import { rangeWindow, type Period, type RangePreset } from "@/lib/periods";
export { parseYearMonth } from "@/lib/months";


// ── "Where is the money": what the business owns and owes right now ──

export interface NetPosition {
  bank: number;
  /** Sum of courier balances (negative = we owe them). */
  couriers: number;
  /** Units on the shelf (incl. reserved) at average cost. */
  stock: number;
  /** Parcels out with couriers, not yet delivered, at cost. */
  withCouriers: number;
  /** Paid for purchases that haven't arrived yet. */
  purchasesOnTheWay: number;
  founderLoan: number;
  /** Received purchases not fully paid. */
  owedToSuppliers: number;
  /** Turnover tax accrued on all deliveries minus tax paid (estimate; null when not tracked). */
  taxOwed: number | null;
  assets: number;
  liabilities: number;
  netWorth: number;
  reconciled: boolean;
  reconciliationGap: number;
}

/** Money still to come in (a forecast: not part of net worth). */
export interface ExpectedIncome {
  /** Parcels out with couriers, not delivered yet. */
  onTheWay: { count: number; cash: number; courierFees: number; net: number };
  /** Confirmed orders not shipped yet. */
  toShip: { count: number; value: number };
  /** Courier balance now + net of parcels on the way. */
  fromCouriers: number;
}

async function expectedIncome(courierBalance: number): Promise<ExpectedIncome> {
  const [shipped, confirmed] = await Promise.all([
    prisma.order.aggregate({
      where: { status: OrderStatus.SHIPPED },
      _count: true,
      _sum: { expectedPrice: true, shippingFee: true, additionalCosts: true },
    }),
    prisma.order.aggregate({
      where: { status: OrderStatus.CONFIRMED },
      _count: true,
      _sum: { expectedPrice: true },
    }),
  ]);
  const cash = shipped._sum.expectedPrice ?? 0;
  const courierFees = (shipped._sum.shippingFee ?? 0) + (shipped._sum.additionalCosts ?? 0);
  return {
    onTheWay: { count: shipped._count, cash, courierFees, net: cash - courierFees },
    toShip: { count: confirmed._count, value: confirmed._sum.expectedPrice ?? 0 },
    fromCouriers: courierBalance + cash - courierFees,
  };
}

async function netPosition(taxRate: number): Promise<NetPosition> {
  const [bank, accounts, stocks, shipped, purchases, loan, reconciliation, deliveredAll, taxPaid] = await Promise.all([
    bankReconciliation.getCurrentBankBalance(),
    courierAccounts(),
    prisma.stock.findMany({ select: { quantityOnHand: true, averageCost: true } }),
    prisma.order.findMany({
      where: { status: OrderStatus.SHIPPED },
      select: { productCost: true, quantity: true },
    }),
    prisma.purchase.findMany({
      where: { status: { not: PurchaseStatus.CANCELLED } },
      select: {
        status: true,
        lines: { select: { quantity: true, unitPrice: true } },
        costs: { select: { amount: true } },
        payments: { select: { amount: true } },
      },
    }),
    founderLoanService.getFounderLoanBalance(),
    bankReconciliation.reconcileBankBalance(),
    taxRate > 0
      ? prisma.order.findMany({
          where: { status: OrderStatus.DELIVERED },
          select: {
            expectedPrice: true, cashCollected: true, actualPaidPrice: true, productCost: true,
            quantity: true, deliveredQuantity: true, shippingFee: true, additionalCosts: true,
          },
        })
      : Promise.resolve([]),
    taxRate > 0
      ? prisma.expense.aggregate({ where: { type: ExpenseType.TAX, isVirtual: { not: true } }, _sum: { amount: true } })
      : Promise.resolve(null),
  ]);

  const couriers = accounts.reduce((s, a) => s + a.balance.balance, 0);
  const stock = stocks.reduce((s, x) => s + x.quantityOnHand * (x.averageCost ?? 0), 0);
  const withCouriers = shipped.reduce((s, o) => s + o.productCost * o.quantity, 0);

  let purchasesOnTheWay = 0;
  let owedToSuppliers = 0;
  for (const p of purchases) {
    const t = purchaseTotals(p.lines, p.costs, p.payments);
    if (p.status === PurchaseStatus.RECEIVED) owedToSuppliers += Math.max(0, t.outstanding);
    else purchasesOnTheWay += Math.min(t.paid, t.total);
  }

  const taxOwed = taxRate > 0
    ? Math.max(0, deliveredAll.reduce((s, o) => s + orderGrossRevenue(o), 0) * taxRate / 100 - (taxPaid?._sum.amount ?? 0))
    : null;

  const assets = bank + Math.max(0, couriers) + stock + withCouriers + purchasesOnTheWay;
  const liabilities = loan.currentBalance + owedToSuppliers + Math.max(0, -couriers) + (taxOwed ?? 0);
  return {
    bank, couriers, stock, withCouriers, purchasesOnTheWay,
    founderLoan: loan.currentBalance, owedToSuppliers, taxOwed,
    assets, liabilities, netWorth: assets - liabilities,
    reconciled: reconciliation.isBalanced, reconciliationGap: reconciliation.discrepancy,
  };
}

// ── The report ──

export interface HistoryRow extends YearMonth {
  partial: boolean;
  revenue: number;
  grossProfit: number;
  marketing: number;
  netProfit: number;
  delivered: number;
  deliveryRate: number | null;
}

export interface FinanceReport {
  selected: YearMonth & { start: Date; end: Date; partial: boolean };
  /** Set when the report covers a date range instead of a calendar month. */
  range: { preset: RangePreset | null; from: string; to: string } | null;
  comparison: YearMonth & { start: Date; end: Date; partial: boolean };
  current: PeriodFinancials;
  previous: PeriodFinancials;
  position: NetPosition;
  expected: ExpectedIncome;
  history: HistoryRow[];
  /** Products of the selected period with their Meta ad spend. */
  products: WithAds<ProductResult>[];
  /** Money paid for stock (purchase payments), by when it was paid. Not an expense: reaches profit as cost of goods. */
  stockSpend: { period: number; periodByFounder: number; allTime: number; allTimeByFounder: number };
  /** Synced Meta spend of the period: total and the part on campaigns not linked to a product. */
  ads: { total: number; unassigned: number; synced: boolean };
  /** Months the picker offers, newest first (from the first order on). */
  months: YearMonth[];
  /** The month of the first order; null when there are none yet. */
  firstMonth: YearMonth | null;
  /** False when the comparison period is before the first order: there is nothing to compare with. */
  comparable: boolean;
  /** Leads and confirmations in the period, and what each cost in ads. */
  acquisition: { leads: number; confirmed: number; costPerLead: number | null; costPerConfirmed: number | null };
  /** Free cash, how long it lasts, and whether the next purchase is affordable. */
  cash: CashPlan;
  /** Profit per order, break-even targets, refusals by city, cash cycle, stock turnover, repeat buyers. */
  unit: UnitEconomics;
  /** Running month only: straight-line month-end estimate at the pace so far. */
  projection: { revenue: number; grossProfit: number; netProfit: number; orderCount: number } | null;
  timeZone: string;
}

const HISTORY_MONTHS = 12;
const inclusive = (end: Date) => new Date(end.getTime() - 1);

export async function getFinanceReport(requested: YearMonth | Period | null, now = new Date()): Promise<FinanceReport> {
  const { timeZone, turnoverTaxRate } = await getSettings();
  const period: Period = requested && "kind" in requested ? requested : { kind: "month", month: requested };
  const thisMonth = yearMonthInZone(now, timeZone);
  const isRange = period.kind === "range";
  // The month the page is "in": the chosen one (never a future month), or the month a range ends in.
  const asked = period.kind === "month" ? period.month : yearMonthInZone(inclusive(period.end), timeZone);
  const chosen = asked && monthIndex(asked) <= monthIndex(thisMonth) ? asked : thisMonth;
  const offset = monthIndex(chosen) - monthIndex(thisMonth);

  const month = monthRangeInZone(now, timeZone, offset);
  const prev = monthRangeInZone(now, timeZone, offset - 1);
  const sel = period.kind === "range" ? { ...month, start: period.start, end: period.end } : month;
  const win = period.kind === "range" ? rangeWindow(period, now) : comparisonWindow(sel, prev, now);

  const firstOrder = await prisma.order.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const firstMonth = firstOrder ? yearMonthInZone(firstOrder.createdAt, timeZone) : null;

  // The history table always ends at the current month when a range is shown.
  const historyOffset = isRange ? 0 : offset;
  const historyRanges = Array.from({ length: HISTORY_MONTHS }, (_, i) => monthRangeInZone(now, timeZone, historyOffset - i));

  // A range takes its days' share of monthly expenses and the ad spend of exactly those days.
  const anySynced = await prisma.adSpendDay.count({ take: 1 });
  const adsOf = (start: Date, end: Date) => adSpendForDays(dayInZone(start, timeZone), dayInZone(inclusive(end), timeZone));
  const [periodAds, compareAds] = await Promise.all([
    adsOf(win.start, win.end),
    isRange && anySynced > 0 ? adsOf(win.compareStart, win.compareEnd) : Promise.resolve(null),
  ]);
  const rangeOptions = (ads: { total: number } | null) =>
    isRange ? { prorate: true, adSpend: anySynced > 0 && ads ? ads.total : null } : {};

  const [current, previous, position, history] = await Promise.all([
    financialCalculator.calculatePeriodFinancials(win.start, inclusive(win.end), rangeOptions(periodAds)),
    financialCalculator.calculatePeriodFinancials(win.compareStart, inclusive(win.compareEnd), rangeOptions(compareAds)),
    netPosition(turnoverTaxRate),
    Promise.all(historyRanges.map(async (r): Promise<HistoryRow> => {
      const partial = now < r.end;
      const f = await financialCalculator.calculatePeriodFinancials(r.start, inclusive(partial ? now : r.end));
      return {
        year: r.year, month: r.month, partial,
        revenue: f.totalRevenue, grossProfit: f.grossProfit, marketing: f.marketingExpenses,
        netProfit: f.netProfit, delivered: f.orderCount, deliveryRate: f.deliveryRate,
      };
    })),
  ]);

  const months = sinceFirstMonth(Array.from({ length: 24 }, (_, i) => {
    const r = monthRangeInZone(now, timeZone, -i);
    return { year: r.year, month: r.month };
  }), firstMonth);
  const comparable = isRange
    ? !firstOrder || win.compareEnd > firstOrder.createdAt
    : !firstMonth || monthIndex(prev) >= monthIndex(firstMonth);
  const scale = (v: number) => projectMonthEnd(v, sel, now);
  // Days of the running month that had a delivery: too few and the pace means nothing.
  const activeDays = !isRange && win.partial
    ? distinctDays(
        (await prisma.order.findMany({
          where: { status: OrderStatus.DELIVERED, deliveredAt: { gte: win.start, lt: win.end } },
          select: { deliveredAt: true },
        })).flatMap((o) => (o.deliveredAt ? [o.deliveredAt] : [])),
        timeZone,
      )
    : 0;
  const projection = !isRange && win.partial && activeDays >= MIN_FORECAST_DAYS && scale(1) != null
    ? {
        revenue: scale(current.totalRevenue)!,
        grossProfit: scale(current.grossProfit)!,
        netProfit: scale(current.netProfit)!,
        orderCount: Math.round(scale(current.orderCount)!),
      }
    : null;

  const paidIn = (where: Prisma.PurchasePaymentWhereInput) =>
    prisma.purchasePayment.groupBy({ by: ["payer"], where, _sum: { amount: true } });
  const [expected, periodPaid, allPaid] = await Promise.all([
    expectedIncome(position.couriers),
    paidIn({ paidAt: { gte: win.start, lt: win.end } }),
    paidIn({}),
  ]);
  // Acquisition: leads that came in and orders confirmed during the period.
  const incoming: Prisma.OrderWhereInput = INCOMING_LEADS;
  const [leadCount, loggedConfirmations, unloggedConfirmations, lastPurchase] = await Promise.all([
    prisma.order.count({ where: { ...incoming, createdAt: { gte: win.start, lt: win.end } } }),
    prisma.orderEvent.findMany({
      where: { kind: "STAGE_CHANGED", toStatus: OrderStatus.CONFIRMED, createdAt: { gte: win.start, lt: win.end } },
      distinct: ["orderId"],
      select: { orderId: true },
    }),
    // Site orders confirmed before the order history was kept have no confirmation
    // event: count them by the day they came in, so older months don't read 0.
    prisma.order.count({
      where: {
        type: "ORDER",
        submissionId: { not: null },
        ...NOT_TEST,
        createdAt: { gte: win.start, lt: win.end },
        events: { none: { kind: "STAGE_CHANGED", toStatus: OrderStatus.CONFIRMED } },
      },
    }),
    prisma.purchase.findFirst({
      where: { status: { not: PurchaseStatus.CANCELLED } },
      orderBy: { createdAt: "desc" },
      include: { lines: true, costs: true, payments: true },
    }),
  ]);
  const acquisition = {
    leads: leadCount,
    confirmed: loggedConfirmations.length + unloggedConfirmations,
    ...acquisitionCosts(current.marketingExpenses, leadCount, loggedConfirmations.length + unloggedConfirmations),
  };
  const periodDays = Math.max(1, (win.end.getTime() - win.start.getTime()) / 86_400_000);
  const cash = cashPlan({
    bank: position.bank,
    owedToSuppliers: position.owedToSuppliers,
    taxOwed: position.taxOwed,
    expectedFromCouriers: expected.fromCouriers,
    dailySpend: (current.marketingExpenses + current.operatingExpenses) / periodDays,
    reorderCost: lastPurchase ? purchaseTotals(lastPurchase.lines, lastPurchase.costs, []).total : null,
  });

  const unit = await getUnitEconomics({
    start: win.start, end: win.end, financials: current, leads: leadCount,
    stockValue: position.stock + position.withCouriers,
  });

  const sum = (rows: { payer: string; _sum: { amount: number | null } }[], payer?: string) =>
    rows.filter((r) => !payer || r.payer === payer).reduce((t, r) => t + (r._sum.amount ?? 0), 0);
  const blank = (productId: string, title: string): ProductResult => ({
    productId, title, delivered: 0, failed: 0, units: 0, revenue: 0,
    productCost: 0, deliveryCosts: 0, failedCosts: 0, profit: 0,
  });
  const { rows: products, unassigned } = attachAdSpend(current.products, periodAds.byProduct, blank);

  return {
    selected: { year: sel.year, month: sel.month, start: sel.start, end: win.end, partial: win.partial },
    range: period.kind === "range"
      ? { preset: period.preset, from: dayInZone(period.start, timeZone), to: dayInZone(inclusive(period.end), timeZone) }
      : null,
    comparison: { year: prev.year, month: prev.month, start: win.compareStart, end: win.compareEnd, partial: win.partial },
    current, previous, position, expected, history: sinceFirstMonth(history, firstMonth), months, timeZone,
    firstMonth, comparable, projection, acquisition, cash, unit,
    stockSpend: {
      period: sum(periodPaid), periodByFounder: sum(periodPaid, "FOUNDER"),
      allTime: sum(allPaid), allTimeByFounder: sum(allPaid, "FOUNDER"),
    },
    products, ads: { total: periodAds.total, unassigned, synced: anySynced > 0 },
  };
}
