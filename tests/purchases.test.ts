import assert from "node:assert/strict";
import { test } from "node:test";
import { allocate, averageAfterReceipt, averageAfterRemoval, purchaseTotals } from "../src/lib/purchases";

test("freight follows weight, customs follows value", () => {
  // Lamp: 10 × 20₾, 2 kg each (20 kg, 200₾). Mug: 10 × 5₾, 0.5 kg each (5 kg, 50₾).
  const [lamp, mug] = allocate(
    [
      { quantity: 10, unitPrice: 20, unitWeightKg: 2 },
      { quantity: 10, unitPrice: 5, unitWeightKg: 0.5 },
    ],
    [
      { kind: "FREIGHT", amount: 50 }, // 40 / 10 by kg
      { kind: "CUSTOMS", amount: 25 }, // 20 / 5 by value
    ],
  );
  assert.equal(lamp.extras, 60);
  assert.equal(mug.extras, 15);
  assert.equal(lamp.landedUnitCost, 26);
  assert.equal(mug.landedUnitCost, 6.5);
});

test("missing units raise the cost of those that arrived", () => {
  const [line] = allocate([{ quantity: 10, unitPrice: 9, unitWeightKg: 1, receivedQuantity: 9 }], [{ kind: "OTHER", amount: 9 }]);
  assert.equal(line.landedUnitCost, 11); // (90 + 9) / 9
  const [none] = allocate([{ quantity: 5, unitPrice: 1, unitWeightKg: 1, receivedQuantity: 0 }], []);
  assert.equal(none.landedUnitCost, null);
});

test("without weights or prices the extras still land on the batch", () => {
  const lines = allocate(
    [
      { quantity: 1, unitPrice: 0, unitWeightKg: 0 },
      { quantity: 3, unitPrice: 0, unitWeightKg: 0 },
    ],
    [{ kind: "FREIGHT", amount: 8 }],
  );
  assert.deepEqual(lines.map((l) => l.extras), [2, 6]);
});

test("undoing a receipt removes exactly the value the batch added", () => {
  // 10 on hand at 10₾; 10 arrive at 16₾ → average 13.
  const avg = averageAfterReceipt(10, 10, 16, 10);
  assert.equal(avg, 13);
  // Nothing sold in between: back to the old average.
  assert.equal(averageAfterRemoval(avg, 20, 16, 10), 10);
  // 5 sold at 13 meanwhile: 15 × 13 − 10 × 16 = 35 left for 5 units.
  assert.equal(averageAfterRemoval(avg, 15, 16, 10), 7);
  // First stock ever: the batch cost is the average.
  assert.equal(averageAfterReceipt(null, 0, 7.5, 4), 7.5);
  // Removing everything leaves the average alone (nothing left to value).
  assert.equal(averageAfterRemoval(7.5, 4, 7.5, 4), 7.5);
});

test("purchase totals: total, paid and what's still owed", () => {
  assert.deepEqual(
    purchaseTotals([{ quantity: 10, unitPrice: 20 }], [{ amount: 50 }, { amount: 25 }], [{ amount: 200 }]),
    { goods: 200, extras: 75, total: 275, paid: 200, outstanding: 75 },
  );
});
