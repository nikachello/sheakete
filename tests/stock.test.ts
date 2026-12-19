import assert from "node:assert/strict";
import { test } from "node:test";
import { abcCategory, availableUnits, daysUntilStockout, stockSeverity } from "../src/lib/stock";

test("a negative reserved count is not extra stock", () => {
  // Live case: on hand 5, reserved -51 was shown as 56 available.
  assert.equal(availableUnits({ quantityOnHand: 5, quantityReserved: -51 }), 5);
  assert.equal(availableUnits({ quantityOnHand: 5, quantityReserved: 2 }), 3);
  assert.equal(availableUnits({ quantityOnHand: 2, quantityReserved: 5 }), 0);
  assert.equal(availableUnits({ quantityOnHand: null, quantityReserved: null }), 0);
});

test("days until stockout", () => {
  assert.equal(daysUntilStockout(6, 1.5), 4);
  assert.equal(daysUntilStockout(0, 1.5), 0);
  assert.equal(daysUntilStockout(5, 0), Infinity);
});

test("severity is measured against the restock lead time", () => {
  assert.equal(stockSeverity(0, 0, 14), "CRITICAL");
  assert.equal(stockSeverity(5, 3.3, 14), "CRITICAL"); // 5 lamps at 1.5/day
  assert.equal(stockSeverity(15, 10, 14), "WARNING");
  assert.equal(stockSeverity(60, 40, 14), "INFO");
  assert.equal(stockSeverity(5, Infinity, 14), "INFO");
});

test("the top seller is class A even with 100% of revenue", () => {
  assert.equal(abcCategory(0), "A");
  assert.equal(abcCategory(79.9), "A");
  assert.equal(abcCategory(80), "B");
  assert.equal(abcCategory(94.9), "B");
  assert.equal(abcCategory(95), "C");
});
