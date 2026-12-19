import assert from "node:assert/strict";
import { test } from "node:test";
import { breakEven, cashCycle, outcomesBy, perOrderBreakdown, perProductBreakdown, repeatBuyers, stockTurnover } from "../src/lib/unit-economics";
import type { PeriodFinancials } from "../src/types/financial.types";

// December as the live shop had it: 16 delivered, 4 refused, 138₾ of ads, no running costs.
const december = {
  orderCount: 16, totalRevenue: 1015, productCosts: 339.2, deliveryCosts: 137, extraCosts: 0,
  failedDeliveryCosts: 38, turnoverTax: 0, marketingExpenses: 138, operatingExpenses: 0,
  grossProfit: 500.8, netProfit: 362.8,
} as PeriodFinancials;

const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);

test("the per-order lines add up to the net profit per order", () => {
  const b = perOrderBreakdown(december)!;
  near(b.price, 63.4375);
  near(b.ads, 8.625);
  near(b.refusals, 2.375);
  near(b.net, 22.675);
  near(b.price - b.productCost - b.delivery - b.refusals - b.tax - b.ads - b.overhead, b.net);
});

test("no delivered orders, no breakdown", () => {
  assert.equal(perOrderBreakdown({ ...december, orderCount: 0 }), null);
});

test("break-even: the most ads may cost per delivered order and per lead", () => {
  const b = breakEven(december, 39, 20);
  near(b.maxAdCostPerDelivered, 31.3); // 500.80 / 16
  near(b.maxCostPerLead, 12.84); // 500.80 / 39
  assert.equal(b.ordersPerDayNeeded, 0); // nothing fixed to cover
  near(b.ordersPerDayNow, 0.8);
});

test("break-even: orders per day that cover the running costs", () => {
  // 600₾ of rent over 30 days = 20₾ a day; an order leaves 31.30 − 8.63 = 22.675 after ads.
  const b = breakEven({ ...december, operatingExpenses: 600 }, 39, 30);
  near(b.fixedPerDay, 20);
  near(b.ordersPerDayNeeded, 20 / 22.675);
});

test("break-even: no volume helps when ads cost more than an order earns", () => {
  const b = breakEven({ ...december, marketingExpenses: 600, operatingExpenses: 100 }, 39, 30);
  assert.equal(b.ordersPerDayNeeded, null);
});

test("refusals are grouped by city, worst first", () => {
  const rows = [
    { key: "თბილისი", failed: false, lost: 0 },
    { key: "თბილისი", failed: false, lost: 0 },
    { key: "თბილისი", failed: true, lost: 5 },
    { key: "ბათუმი", failed: true, lost: 10 },
    { key: "ბათუმი ", failed: true, lost: 10 },
    { key: "ბათუმი", failed: false, lost: 0 },
    { key: null, failed: false, lost: 0 },
  ];
  const [first, second, third] = outcomesBy(rows);
  assert.deepEqual(first, { key: "ბათუმი", delivered: 1, failed: 2, failedRate: (2 / 3) * 100, lost: 20 });
  assert.equal(second.key, "თბილისი");
  assert.equal(second.lost, 5);
  assert.equal(third.key, "—");
});

test("cash cycle averages the days until the courier paid", () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, n));
  const c = cashCycle([
    { shippedAt: day(5), deliveredAt: day(7), paidAt: day(14) }, // 9 and 7 days
    { shippedAt: null, deliveredAt: day(8), paidAt: day(17) }, // 9 days from delivery
  ]);
  assert.equal(c.orders, 2);
  assert.equal(c.shipToPaidDays, 9);
  assert.equal(c.deliveredToPaidDays, 8);
  assert.deepEqual(cashCycle([]), { orders: 0, shipToPaidDays: null, deliveredToPaidDays: null });
});

test("stock turnover: days the stock lasts at this pace", () => {
  // 92.20₾ on the shelf, 339.20₾ of goods sold in 20 days = 16.96₾ a day.
  const t = stockTurnover(92.2, 339.2, 20);
  near(t.daysOfStock, 5.44);
  near(t.turnsPerYear, 67.14);
  assert.deepEqual(stockTurnover(92.2, 0, 20), { daysOfStock: null, turnsPerYear: null });
});

test("repeat buyers: a phone seen before, or twice in the period", () => {
  const r = repeatBuyers(["a", "b", "a", "c"], new Set(["c"]));
  assert.deepEqual(r, { orders: 4, repeat: 2, share: 50 });
  assert.equal(repeatBuyers([], new Set()).share, null);
});

test("perProductBreakdown: each product's own price, costs, ads and margin per delivered order", () => {
  const rows = perProductBreakdown([
    { productId: "a", title: "ნათურა", delivered: 10, failed: 2, revenue: 640, productCost: 200, deliveryCosts: 70, failedCosts: 20, adSpend: 100 },
    { productId: "b", title: "სანათი", delivered: 20, failed: 0, revenue: 1000, productCost: 700, deliveryCosts: 140, failedCosts: 0, adSpend: 300 },
    { productId: "c", title: "მხოლოდ უარი", delivered: 0, failed: 3, revenue: 0, productCost: 0, deliveryCosts: 0, failedCosts: 21 },
  ], true);
  assert.deepEqual(rows.map((r) => r.title), ["სანათი", "ნათურა"]);
  const [b, a] = rows;
  assert.deepEqual([a.price, a.productCost, a.delivery, a.refusals, a.ads, a.net], [64, 20, 7, 2, 10, 25]);
  assert.ok(Math.abs(a.margin! - 39.0625) < 1e-9);
  // Sells at a loss once its own ads are counted: the blended average would hide it.
  assert.equal(b.net, 50 - 35 - 7 - 0 - 15);
  assert.ok(b.net < 0);
  // Without per-product ad spend the ads line is unknown, not zero.
  const noAds = perProductBreakdown([{ productId: "a", title: "x", delivered: 2, failed: 0, revenue: 100, productCost: 40, deliveryCosts: 10, failedCosts: 0 }], false);
  assert.equal(noAds[0].ads, null);
  assert.equal(noAds[0].net, 25);
});
