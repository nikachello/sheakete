import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, settingsSchema } from "../src/lib/settings";
import {
  findPlace,
  parcelWeight,
  placeLabel,
  quote,
  zoneFor,
  type CourierPlace,
  type CourierRateRow,
} from "../src/lib/courier";
import { FinancialCalculatorService } from "../src/services/financial/financial-calculator.service";
import type { OrderRepository } from "../src/repositories/order.repository";
import type { ExpenseRepository } from "../src/repositories/expense.repository";

// Real rows from the courier's list (districtType as they publish it).
const place = (name: string, municipality: string, districtType: number, expressSupported = true): CourierPlace =>
  ({ id: `${municipality}/${name}`, name, municipality, districtType, expressSupported });

const TBILISI = place("თბილისი", "თბილისი", 1);
const AVCHALA = place("ავჭალა", "თბილისი", 2);
const ABASHA = place("აბაშა", "აბაშა", 3);
const BULVANI = place("ბულვანი", "აბაშა", 4);
const MESTIA = place("მესტია", "მესტია", 5, false);
const USHGULI = place("უშგული", "მესტია", 6, false);
const ETSERI_ABASHA = place("ეწერი", "აბაშა", 4);
const ETSERI_SENAKI = place("ეწერი", "სენაკი", 4);

test("place types map to the tariff's six zones, relative to Tbilisi", () => {
  const z = (p: CourierPlace) => zoneFor(p, "თბილისი");
  assert.equal(z(TBILISI), "SAME_CITY");
  assert.equal(z(AVCHALA), "LOCAL_VILLAGE");
  assert.equal(z(ABASHA), "OTHER_CITY");
  assert.equal(z(BULVANI), "OTHER_VILLAGE");
  assert.equal(z(MESTIA), "MOUNTAIN_CITY");
  assert.equal(z(USHGULI), "MOUNTAIN_VILLAGE");
});

test("zones follow the origin setting instead of assuming Tbilisi", () => {
  assert.equal(zoneFor(ABASHA, "აბაშა"), "SAME_CITY");
  assert.equal(zoneFor(BULVANI, "აბაშა"), "LOCAL_VILLAGE");
  assert.equal(zoneFor(TBILISI, "აბაშა"), "OTHER_CITY");
  assert.equal(zoneFor(AVCHALA, "აბაშა"), "OTHER_VILLAGE");
});

test("typed text finds the place; ambiguous village names need the municipality", () => {
  const places = [TBILISI, ABASHA, BULVANI, ETSERI_ABASHA, ETSERI_SENAKI];
  assert.equal(findPlace(places, " ქ. თბილისი "), TBILISI);
  assert.equal(findPlace(places, "ბულვანი"), BULVANI, "unique name is enough");
  assert.equal(findPlace(places, "ეწერი"), null, "two villages called ეწერი");
  assert.equal(findPlace(places, placeLabel(ETSERI_SENAKI)), ETSERI_SENAKI);
  assert.equal(placeLabel(ABASHA), "აბაშა");
  assert.equal(placeLabel(BULVANI), "ბულვანი, აბაშა");
  assert.equal(findPlace(places, ""), null);
});

test("places the courier lists twice: merged when same type, refused when types differ", () => {
  const rokhi = [place("როხი", "ბაღდათი", 4, true), place("როხი", "ბაღდათი", 4, false)];
  const merged = findPlace(rokhi, "როხი, ბაღდათი");
  assert.equal(merged?.districtType, 4);
  assert.equal(merged?.expressSupported, false, "express only if every copy allows it");

  const zvare = [place("ზვარე", "ქედა", 6), place("ზვარე", "ქედა", 4)];
  assert.equal(findPlace(zvare, "ზვარე, ქედა"), null, "mountain vs regular village: price unknown");
});

const RATES: CourierRateRow[] = [
  { zone: "SAME_CITY", maxWeightKg: 3.5, standardFee: 5, expressFee: 6 },
  { zone: "SAME_CITY", maxWeightKg: 7, standardFee: 8, expressFee: 9 },
  { zone: "SAME_CITY", maxWeightKg: 10, standardFee: 10, expressFee: 12 },
  { zone: "SAME_CITY", maxWeightKg: 15, standardFee: 13, expressFee: 14 },
  { zone: "OTHER_VILLAGE", maxWeightKg: 3.5, standardFee: 13, expressFee: 13 },
];

test("price comes from the weight bracket; bracket edges are inclusive", () => {
  assert.equal(quote(RATES, "SAME_CITY", 1.2, false)?.fee, 5);
  assert.equal(quote(RATES, "SAME_CITY", 3.5, false)?.fee, 5, "3.5 kg is still the first bracket");
  assert.equal(quote(RATES, "SAME_CITY", 3.51, false)?.fee, 8);
  assert.equal(quote(RATES, "SAME_CITY", 9, true)?.fee, 12, "express price");
  assert.deepEqual(quote(RATES, "SAME_CITY", 8, false), { zone: "SAME_CITY", express: false, fee: 10, minKg: 7, maxKg: 10 });
  assert.equal(quote(RATES, "SAME_CITY", 16, false), null, "heavier than every bracket");
  assert.equal(quote(RATES, "OTHER_VILLAGE", 0, false)?.fee, 13, "no weight = lightest bracket");
  assert.equal(quote(RATES, "MOUNTAIN_CITY", 1, false), null, "zone without rates");
});

test("parcel weight is unit weight × quantity", () => {
  assert.equal(parcelWeight(1.2, 3), 3.6);
  assert.equal(parcelWeight(0.35, 10), 3.5);
  assert.equal(parcelWeight(2, 0), 2, "quantity below 1 counts as 1");
});

test("settings: defaults fill every key; invalid values are rejected", () => {
  assert.equal(DEFAULT_SETTINGS.turnoverTaxRate, 0);
  assert.equal(DEFAULT_SETTINGS.originMunicipality, "თბილისი");
  assert.equal(settingsSchema.shape.turnoverTaxRate.safeParse(150).success, false);
  assert.equal(settingsSchema.shape.shopName.safeParse("  ").success, false);
  assert.equal(settingsSchema.shape.courierPlacesUrl.safeParse("http://example.com/x").success, false, "https only");
});

function calculator(taxRate: number, expenses: { type: string; amount: number }[]) {
  const orderRepo = {
    findDeliveredInPeriod: async () => [
      { expectedPrice: 1000, cashCollected: 1000, actualPaidPrice: null, productCost: 300, quantity: 1, shippingFee: 0, additionalCosts: 0 },
    ],
    findFailedInPeriod: async () => [],
  } as unknown as OrderRepository;
  const expenseRepo = {
    findInPeriod: async () => expenses.map((e) => ({ ...e, isVirtual: false })),
  } as unknown as ExpenseRepository;
  return new FinancialCalculatorService(orderRepo, expenseRepo, async () => taxRate, async () => "Asia/Tbilisi");
}

test("turnover tax is accrued on revenue and tax payments are not counted twice", async () => {
  const expenses = [{ type: "RENT", amount: 100 }, { type: "TAX", amount: 10 }];

  const tracked = await calculator(1, expenses).calculatePeriodFinancials(new Date(0), new Date());
  assert.equal(tracked.turnoverTax, 10);
  assert.equal(tracked.operatingExpenses, 100, "TAX payment excluded: it settles the accrual");
  assert.equal(tracked.netProfit, 1000 - 300 - 100 - 10);

  const untracked = await calculator(0, expenses).calculatePeriodFinancials(new Date(0), new Date());
  assert.equal(untracked.turnoverTax, 0);
  assert.equal(untracked.operatingExpenses, 110, "rate 0: tax expenses count as before");
  assert.equal(untracked.netProfit, tracked.netProfit);
});

test("per-order economics, delivery rate and break-even ROAS", async () => {
  const orderRepo = {
    findDeliveredInPeriod: async () => [
      { expectedPrice: 100, cashCollected: 100, actualPaidPrice: null, productCost: 20, quantity: 1, shippingFee: 6, additionalCosts: 0, productId: "p1", productTitle: "Lamp" },
      { expectedPrice: 100, cashCollected: 100, actualPaidPrice: null, productCost: 20, quantity: 1, shippingFee: 6, additionalCosts: 0, productId: "p1", productTitle: "Lamp" },
      { expectedPrice: 100, cashCollected: 100, actualPaidPrice: null, productCost: 20, quantity: 1, shippingFee: 6, additionalCosts: 0, productId: "p1", productTitle: "Lamp" },
    ],
    findFailedInPeriod: async () => [
      { status: "REFUSED", returnFee: 6, shippingFee: 6, additionalCosts: 0, productId: "p1", productTitle: "Lamp" },
    ],
  } as unknown as OrderRepository;
  const expenseRepo = {
    findInPeriod: async () => [{ type: "MARKETING", amount: 60, isVirtual: false }],
  } as unknown as ExpenseRepository;
  const f = await new FinancialCalculatorService(orderRepo, expenseRepo, async () => 0, async () => "Asia/Tbilisi")
    .calculatePeriodFinancials(new Date(0), new Date());

  assert.equal(f.productCosts, 60);
  assert.equal(f.deliveryCosts, 18);
  assert.equal(f.grossProfit, 300 - 60 - 18 - 6);
  assert.equal(f.deliveryRate, 75); // 3 delivered of 4 outcomes
  assert.equal(f.adCostPerDelivered, 20);
  assert.equal(f.netProfitPerDelivered, (216 - 60) / 3);
  assert.equal(f.roas, 5);
  assert.equal(f.breakEvenRoas, 300 / 216);
  assert.deepEqual(
    { delivered: f.products[0].delivered, failed: f.products[0].failed, profit: f.products[0].profit },
    { delivered: 3, failed: 1, profit: 216 },
  );
});

test("a date range takes its days' share of monthly expenses and the ad spend of those days", async () => {
  const orderRepo = { findDeliveredInPeriod: async () => [], findFailedInPeriod: async () => [] } as unknown as OrderRepository;
  const expenseRepo = {
    findInPeriod: async () => [
      { type: "RENT", amount: 310, month: 12, year: 2026, isVirtual: false, reference: null },
      { type: "MARKETING", amount: 62, month: 12, year: 2026, isVirtual: false, reference: null }, // a blogger, typed by hand
      { type: "MARKETING", amount: 500, month: 12, year: 2026, isVirtual: false, reference: "meta-ads:2026-12" }, // booked by the sync
    ],
  } as unknown as ExpenseRepository;
  const calc = new FinancialCalculatorService(orderRepo, expenseRepo, async () => 0, async () => "Asia/Tbilisi");
  // 1–10 December in Tbilisi: 10 of 31 days.
  const start = new Date("2026-11-30T20:00:00Z");
  const end = new Date(new Date("2026-12-10T20:00:00Z").getTime() - 1);

  const range = await calc.calculatePeriodFinancials(start, end, { prorate: true, adSpend: 150 });
  assert.ok(Math.abs(range.operatingExpenses - 100) < 1e-6, "10/31 of the rent");
  assert.ok(Math.abs(range.marketingExpenses - (150 + 20)) < 1e-6, "those days' Meta spend + the blogger's share, not the monthly Meta total");

  const noSync = await calc.calculatePeriodFinancials(start, end, { prorate: true });
  assert.ok(Math.abs(noSync.marketingExpenses - (562 * 10) / 31) < 1e-6, "without daily data the monthly ad expense is shared by days too");

  const month = await calc.calculatePeriodFinancials(start, end);
  assert.equal(month.operatingExpenses, 310, "the month view is unchanged");
  assert.equal(month.marketingExpenses, 562);
});
