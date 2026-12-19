import { test } from "node:test";
import assert from "node:assert/strict";
import { packingListHtml, pickTotals, type PackingOrder } from "../src/lib/packing-list";

const order = (o: Partial<PackingOrder>): PackingOrder => ({
  id: "3f9a1c2e-85d2-44f1-81ac-5d21f146eff4", customerName: "ნინო", customerPhone: "555123456", city: "ბათუმი",
  address: "რუსთაველის 10", productTitle: "სანათი", quantity: 1, expectedPrice: 59, notes: null, ...o,
});

test("pick totals add up units per product, largest first", () => {
  const totals = pickTotals([order({ quantity: 2 }), order({ productTitle: "კაბელი" }), order({ quantity: 3 }), order({ productTitle: null })]);
  assert.deepEqual(totals[0], { product: "სანათი", units: 5, parcels: 2 });
  assert.equal(totals.length, 3);
});

test("the sheet shows each parcel, the total to collect, and escapes what customers typed", () => {
  const html = packingListHtml([order({}), order({ customerName: "<script>alert(1)</script>", notes: "ზარი \"5\"-ზე & მერე", expectedPrice: 1000 })], "20.12.2026 10:00");
  assert.ok(html.includes("#3F9A1C"));
  assert.ok(html.includes("555 12 34 56"));
  assert.ok(html.includes("2 ამანათი"));
  assert.ok(html.includes("1\u00a0059.00\u00a0₾"), "total to collect");
  assert.ok(!html.includes("<script>alert"), "names are escaped");
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&quot;5&quot;-ზე &amp; მერე"));
});
