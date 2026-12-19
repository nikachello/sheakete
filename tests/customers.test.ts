import assert from "node:assert/strict";
import { test } from "node:test";
import { customerSummary, phoneKey } from "../src/lib/customers";

test("phoneKey: the same number however it was typed", () => {
  for (const p of ["+995555123456", "995 555 12 34 56", "555123456", "555 12-34-56", "00995555123456"]) {
    assert.equal(phoneKey(p), "555123456", p);
  }
  assert.equal(phoneKey("55500001"), "55500001"); // short numbers typed by hand still match themselves
  assert.equal(phoneKey(""), null);
  assert.equal(phoneKey(null), null);
  assert.equal(phoneKey("12"), null);
});

test("customerSummary: counts, money and standing", () => {
  const o = (status: string, day: number, paid = 0, lost = 0) => ({ status, createdAt: new Date(Date.UTC(2026, 11, day)), paid, lost });
  assert.equal(customerSummary([]).standing, "new");
  assert.equal(customerSummary([o("PENDING", 1), o("CANCELLED", 2)]).standing, "new");
  assert.equal(customerSummary([o("DELIVERED", 1, 64)]).standing, "good");
  assert.equal(customerSummary([o("DELIVERED", 1, 64), o("REFUSED", 2, 0, 10)]).standing, "mixed");
  assert.equal(customerSummary([o("REFUSED", 2, 0, 10)]).standing, "risky");
  const s = customerSummary([o("DELIVERED", 1, 64), o("DELIVERED", 3, 59), o("REFUSED", 5, 0, 10), o("RETURNED", 8, 0, 7), o("SHIPPED", 9), o("CANCELLED", 4)]);
  assert.deepEqual(
    [s.orders, s.delivered, s.failed, s.cancelled, s.open, s.spent, s.lost, s.refusalRate, s.standing],
    [6, 2, 2, 1, 1, 123, 17, 50, "risky"],
  );
  assert.equal(s.first?.getUTCDate(), 1);
  assert.equal(s.last?.getUTCDate(), 9);
});
