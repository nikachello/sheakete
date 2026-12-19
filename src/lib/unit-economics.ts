// What one delivered order earns, what refusals cost, and how far ads can go.
// Pure arithmetic over a period's financials: no database.

import type { PeriodFinancials } from "@/types/financial.types";

/** Averages per delivered order. `net` equals price minus every other line. */
export interface OrderBreakdown {
  orders: number;
  price: number;
  productCost: number;
  /** Courier fee and extra costs on delivered parcels. */
  delivery: number;
  /** Courier fees lost on refused / returned parcels, spread over delivered ones. */
  refusals: number;
  tax: number;
  ads: number;
  /** Rent, salaries and other running costs. */
  overhead: number;
  net: number;
}

export function perOrderBreakdown(f: PeriodFinancials): OrderBreakdown | null {
  const n = f.orderCount;
  if (n <= 0) return null;
  return {
    orders: n,
    price: f.totalRevenue / n,
    productCost: f.productCosts / n,
    delivery: (f.deliveryCosts + f.extraCosts) / n,
    refusals: f.failedDeliveryCosts / n,
    tax: f.turnoverTax / n,
    ads: f.marketingExpenses / n,
    overhead: f.operatingExpenses / n,
    net: f.netProfit / n,
  };
}

export interface BreakEven {
  /** Profit one delivered order leaves before ads: the most ads may cost per delivered order. */
  maxAdCostPerDelivered: number | null;
  /** The most a lead may cost, at this period's lead-to-delivered ratio. */
  maxCostPerLead: number | null;
  /** Running costs per day (rent, salaries: everything that isn't ads or per order). */
  fixedPerDay: number;
  /** Delivered orders per day that cover the running costs; null when an order loses money after ads. */
  ordersPerDayNeeded: number | null;
  ordersPerDayNow: number;
}

export function breakEven(f: PeriodFinancials, leads: number, periodDays: number): BreakEven {
  const days = Math.max(1, periodDays);
  const n = f.orderCount;
  const beforeAds = f.grossProfit - f.turnoverTax;
  const perOrder = n > 0 ? beforeAds / n : null;
  const afterAds = perOrder == null ? null : perOrder - f.marketingExpenses / n;
  const fixedPerDay = f.operatingExpenses / days;
  return {
    maxAdCostPerDelivered: perOrder,
    maxCostPerLead: leads > 0 && n > 0 ? beforeAds / leads : null,
    fixedPerDay,
    ordersPerDayNeeded: afterAds == null ? null : fixedPerDay <= 0 ? 0 : afterAds > 0 ? fixedPerDay / afterAds : null,
    ordersPerDayNow: n / days,
  };
}

export interface GroupOutcome {
  key: string;
  delivered: number;
  failed: number;
  /** failed / (delivered + failed), in percent. */
  failedRate: number;
  /** Courier fees lost on the failed parcels. */
  lost: number;
}

/** Delivered vs came-back parcels per group (city, courier…), worst first. */
export function outcomesBy(
  rows: readonly { key: string | null | undefined; failed: boolean; lost: number }[],
): GroupOutcome[] {
  const groups = new Map<string, GroupOutcome>();
  for (const r of rows) {
    const key = r.key?.trim() || "—";
    const g = groups.get(key) ?? { key, delivered: 0, failed: 0, failedRate: 0, lost: 0 };
    if (r.failed) { g.failed++; g.lost += r.lost; } else g.delivered++;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, failedRate: (g.failed / (g.delivered + g.failed)) * 100 }))
    .sort((a, b) => b.failed - a.failed || b.delivered + b.failed - (a.delivered + a.failed) || a.key.localeCompare(b.key));
}

export interface CashCycle {
  /** Orders the averages are based on. */
  orders: number;
  /** Average days from handing the parcel to the courier until its money arrived. */
  shipToPaidDays: number | null;
  /** Average days from delivery until the money arrived. */
  deliveredToPaidDays: number | null;
}

export function cashCycle(
  rows: readonly { shippedAt: Date | null; deliveredAt: Date | null; paidAt: Date }[],
): CashCycle {
  const avg = (pick: (r: (typeof rows)[number]) => Date | null) => {
    const spans = rows.flatMap((r) => {
      const from = pick(r);
      return from ? [Math.max(0, r.paidAt.getTime() - from.getTime()) / 86_400_000] : [];
    });
    return spans.length ? spans.reduce((s, d) => s + d, 0) / spans.length : null;
  };
  return { orders: rows.length, shipToPaidDays: avg((r) => r.shippedAt), deliveredToPaidDays: avg((r) => r.deliveredAt) };
}

export interface StockTurnover {
  /** Days the stock lasts at the period's pace of sales (at cost). */
  daysOfStock: number | null;
  turnsPerYear: number | null;
}

export function stockTurnover(stockValue: number, productCosts: number, periodDays: number): StockTurnover {
  const perDay = productCosts / Math.max(1, periodDays);
  if (perDay <= 0 || stockValue <= 0) return { daysOfStock: null, turnsPerYear: null };
  const daysOfStock = stockValue / perDay;
  return { daysOfStock, turnsPerYear: 365 / daysOfStock };
}

export interface RepeatBuyers {
  orders: number;
  /** Orders from a phone that already had a delivered order. */
  repeat: number;
  share: number | null;
}

/** `phones`: delivered orders of the period, oldest first. `before`: phones with an earlier delivered order. */
export function repeatBuyers(phones: readonly string[], before: ReadonlySet<string>): RepeatBuyers {
  const seen = new Set(before);
  let repeat = 0;
  for (const phone of phones) {
    if (seen.has(phone)) repeat++;
    seen.add(phone);
  }
  return { orders: phones.length, repeat, share: phones.length ? (repeat / phones.length) * 100 : null };
}

/** One product's averages per delivered order. Shared costs (rent, salaries, tax) are not split by product. */
export interface ProductOrderBreakdown {
  productId: string | null;
  title: string;
  orders: number;
  /** Units the customers kept. */
  units: number;
  failed: number;
  price: number;
  productCost: number;
  delivery: number;
  /** Courier fees lost on this product's refused / returned parcels, spread over its delivered ones. */
  refusals: number;
  /** This product's own ad spend per delivered order; null when ad spend is not known per product. */
  ads: number | null;
  /** Price minus the lines above. */
  net: number;
  /** `net` as a share of the price, in percent. */
  margin: number | null;
}

/**
 * The per-order breakdown for each product that had a delivery, most delivered first.
 * `adsKnown` says whether ad spend is tracked per product (Meta synced and linked).
 */
export function perProductBreakdown(
  products: readonly {
    productId: string | null; title: string; delivered: number; failed: number; units?: number;
    revenue: number; productCost: number; deliveryCosts: number; failedCosts: number; adSpend?: number;
  }[],
  adsKnown: boolean,
): ProductOrderBreakdown[] {
  return products
    .filter((p) => p.delivered > 0)
    .map((p) => {
      const n = p.delivered;
      const price = p.revenue / n;
      const ads = adsKnown ? (p.adSpend ?? 0) / n : null;
      const net = price - p.productCost / n - p.deliveryCosts / n - p.failedCosts / n - (ads ?? 0);
      return {
        productId: p.productId, title: p.title, orders: n, units: p.units ?? n, failed: p.failed,
        price, productCost: p.productCost / n, delivery: p.deliveryCosts / n, refusals: p.failedCosts / n,
        ads, net, margin: price > 0 ? (net / price) * 100 : null,
      };
    })
    .sort((a, b) => b.orders - a.orders || a.title.localeCompare(b.title, "ka"));
}
