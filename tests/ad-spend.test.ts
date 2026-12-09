import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  attachAdSpend,
  dayInZone,
  monthDays,
  monthsInRange,
  monthTotals,
  normaliseAdAccountId,
  OTHER_CAMPAIGN_ID,
  parseInsightRows,
  spendByProduct,
  withRemainder,
  type SpendRow,
} from "../src/lib/ad-spend";

test("day arithmetic crosses month and year ends", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});

test("today in Tbilisi starts at 20:00 UTC the day before", () => {
  assert.equal(dayInZone(new Date("2026-12-08T20:30:00Z"), "Asia/Tbilisi"), "2026-12-09");
  assert.equal(dayInZone(new Date("2026-12-08T19:30:00Z"), "Asia/Tbilisi"), "2026-12-08");
});

test("month bounds and the months a range touches", () => {
  assert.deepEqual(monthDays(2028, 2), { since: "2028-02-01", until: "2028-02-29" });
  assert.deepEqual(monthDays(2026, 12), { since: "2026-12-01", until: "2026-12-31" });
  assert.deepEqual(monthsInRange("2026-11-28", "2027-01-03"), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(monthsInRange("2026-12-03", "2026-12-09"), ["2026-12"]);
});

test("insight rows: spend strings parsed, zero rows dropped, bad rows refused", () => {
  const rows = parseInsightRows([
    { date_start: "2026-12-01", campaign_id: "1", campaign_name: "A", spend: "12.34", account_currency: "usd" },
    { date_start: "2026-12-01", campaign_id: "2", campaign_name: "B", spend: "0" },
  ]);
  assert.deepEqual(rows, [{ day: "2026-12-01", campaignId: "1", campaignName: "A", spend: 12.34, currency: "USD" }]);
  assert.throws(() => parseInsightRows([{ date_start: "bad", campaign_id: "1", spend: "1" }]));
  assert.throws(() => parseInsightRows([{ date_start: "2026-12-01", campaign_id: "1", spend: "x" }]));
  const account = parseInsightRows([{ date_start: "2026-12-01", spend: "5" }], "account");
  assert.equal(account[0].campaignId, "account");
});

test("account spend the campaigns don't explain becomes an 'other' row", () => {
  const row = (day: string, campaignId: string, spend: number): SpendRow =>
    ({ day, campaignId, campaignName: campaignId, spend, currency: "USD" });
  const out = withRemainder(
    [row("2026-12-01", "1", 10), row("2026-12-01", "2", 5)],
    [row("2026-12-01", "account", 17.5), row("2026-12-02", "account", 3)],
  );
  const other = out.filter((r) => r.campaignId === OTHER_CAMPAIGN_ID);
  assert.deepEqual(other.map((r) => [r.day, r.spend]), [["2026-12-01", 2.5], ["2026-12-02", 3]]);
  // Fully explained days add nothing.
  assert.equal(withRemainder([row("2026-12-01", "1", 10)], [row("2026-12-01", "account", 10)]).length, 1);
});

test("month totals are rounded per month", () => {
  const t = monthTotals([
    { day: "2026-11-30", spendGel: 10.006 },
    { day: "2026-12-01", spendGel: 1.1 },
    { day: "2026-12-02", spendGel: 2.2 },
  ]);
  assert.equal(t.get("2026-11"), 10.01);
  assert.equal(t.get("2026-12"), 3.3);
});

test("spend is split by linked product; unlinked campaigns pool under null", () => {
  const links = new Map<string, string | null>([["1", "p1"], ["2", "p1"], ["3", null]]);
  const split = spendByProduct(
    [{ campaignId: "1", spendGel: 10 }, { campaignId: "2", spendGel: 5 }, { campaignId: "3", spendGel: 4 }, { campaignId: "9", spendGel: 1 }],
    links,
  );
  assert.deepEqual(split.map((s) => [s.productId, s.spendGel]), [["p1", 15], [null, 5]]);
});

test("ad spend attaches to products; advertised products without orders still show", () => {
  const p = (productId: string, revenue: number, profit: number) =>
    ({ productId, title: productId, revenue, profit });
  const { rows, unassigned } = attachAdSpend(
    [p("p1", 300, 100), p("p2", 50, 20)],
    [{ productId: "p1", spendGel: 60 }, { productId: "p3", spendGel: 15, title: "New" }, { productId: null, spendGel: 7 }],
    (productId, title) => ({ productId, title, revenue: 0, profit: 0 }),
  );
  const by = new Map(rows.map((r) => [r.productId, r]));
  assert.equal(by.get("p1")!.profitAfterAds, 40);
  assert.equal(by.get("p1")!.roas, 5);
  assert.equal(by.get("p2")!.adSpend, 0);
  assert.equal(by.get("p2")!.roas, null);
  assert.equal(by.get("p3")!.title, "New");
  assert.equal(by.get("p3")!.profitAfterAds, -15);
  assert.equal(unassigned, 7);
});

test("ad account ids are normalised", () => {
  assert.equal(normaliseAdAccountId("1234567890"), "act_1234567890");
  assert.equal(normaliseAdAccountId(" act_1234567890 "), "act_1234567890");
  assert.equal(normaliseAdAccountId(""), null);
  assert.equal(normaliseAdAccountId("act_abc"), null);
});
