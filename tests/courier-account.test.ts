import assert from "node:assert/strict";
import { test } from "node:test";
import { courierBalance, courierCharges, expectedTransfer, type LedgerOrder } from "../src/lib/courier-account";

const order = (o: Partial<LedgerOrder>): LedgerOrder => ({
  status: "DELIVERED", expectedPrice: 100, cashCollected: 100, actualPaidPrice: 94, productCost: 30,
  quantity: 1, deliveredQuantity: null, shippingFee: 6, additionalCosts: 0, returnFee: 0, ...o,
});

const delivered = order({});
const refused = order({ status: "REFUSED", cashCollected: null, actualPaidPrice: null, returnFee: 6 });
const returned = order({ status: "RETURNED", returnFee: 6 });

test("charges match what profit counts", () => {
  assert.equal(courierCharges(delivered), 6);
  assert.equal(courierCharges(refused), 6);
  assert.equal(courierCharges(returned), 12); // delivery + return
});

test("a courier that keeps its fees: transfer = net, balance settles to 0", () => {
  const expected = [delivered, refused].reduce((s, o) => s + expectedTransfer(o, true), 0);
  assert.equal(expected, 88); // 100 − 6 − 6
  const b = courierBalance([delivered, refused], [{ direction: "FROM_COURIER", totalAmount: 88 }]);
  assert.equal(b.balance, 0);
});

test("a courier that invoices: full cash in, invoice paid out, balance settles to 0", () => {
  const expected = [delivered, refused].reduce((s, o) => s + expectedTransfer(o, false), 0);
  assert.equal(expected, 100);
  const b = courierBalance(
    [delivered, refused],
    [{ direction: "FROM_COURIER", totalAmount: 100 }, { direction: "TO_COURIER", totalAmount: 12 }],
  );
  assert.deepEqual(b, { collected: 100, charges: 12, received: 100, paid: 12, balance: 0 });
});

test("a short transfer shows up as money still owed", () => {
  const b = courierBalance([delivered, returned], [{ direction: "FROM_COURIER", totalAmount: 170 }]);
  // collected 200, charges 18 → 182 due, 170 arrived.
  assert.equal(b.balance, 12);
});

test("the courier balance is worded one way everywhere", async () => {
  const { courierDebt, courierDebtLabel } = await import("../src/lib/courier-account");
  assert.equal(courierDebt(12), "owesUs");
  assert.equal(courierDebt(-31), "weOwe");
  assert.equal(courierDebt(0.003), "even");
  assert.equal(courierDebtLabel(12), "კურიერი გვმართებს");
  assert.equal(courierDebtLabel(-31), "კურიერს ვმართებთ");
  assert.equal(courierDebtLabel(12, true), "კურიერები გვმართებენ");
  assert.equal(courierDebtLabel(-31, true), "კურიერებს ვმართებთ");
});
