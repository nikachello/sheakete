import assert from "node:assert/strict";
import { test } from "node:test";
import { unitTotals, unitsKept } from "../src/lib/units";

test("units sold count what customers kept on delivered orders only", () => {
  const orders = [
    { status: "DELIVERED", quantity: 2 },
    { status: "DELIVERED", quantity: 3, deliveredQuantity: 1 }, // partial: kept 1 of 3
    { status: "DELIVERED", quantity: 1, deliveredQuantity: null },
    { status: "REFUSED", quantity: 5 },
    { status: "SHIPPED", quantity: 4 },
  ];
  assert.deepEqual(orders.map(unitsKept), [2, 1, 1, 0, 0]);
  const t = unitTotals(orders);
  assert.deepEqual([t.units, t.delivered], [4, 3]);
  assert.ok(Math.abs(t.perOrder! - 4 / 3) < 1e-12);
  assert.deepEqual(unitTotals([{ status: "PENDING", quantity: 2 }]), { units: 0, delivered: 0, perOrder: null });
});
