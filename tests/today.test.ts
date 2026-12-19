import assert from "node:assert/strict";
import { test } from "node:test";
import { dayRangeInZone, startOfDayInZone, tzOffsetMinutes } from "../src/lib/time";
import {
  ageLabel,
  classifyInTransit,
  classifyToShip,
  courierOwes,
  leadWaitingTooLong,
  packingList,
  type TodayThresholds,
} from "../src/lib/today";
import { canMove } from "../src/lib/orders/stages";
import { courierBalance, expectedTransfer } from "../src/lib/courier-account";

const TBILISI = "Asia/Tbilisi";
const H = 3_600_000;
const D = 24 * H;
const t: TodayThresholds = { callWithinMinutes: 60, shipWithinHours: 24, transitAlertDays: 5, remittanceAlertDays: 7 };

test("'today' starts at local midnight in Tbilisi, not UTC midnight", () => {
  assert.equal(tzOffsetMinutes(new Date("2026-12-10T12:00:00Z"), TBILISI), 240);
  // 21:30 UTC on the 9th is already 01:30 on the 10th in Tbilisi.
  const lateEvening = new Date("2026-12-09T21:30:00Z");
  assert.equal(startOfDayInZone(lateEvening, TBILISI).toISOString(), "2026-12-09T20:00:00.000Z");
  const { start, end } = dayRangeInZone(lateEvening, TBILISI);
  assert.equal(end.getTime() - start.getTime(), D);
  const yesterday = dayRangeInZone(lateEvening, TBILISI, -1);
  assert.equal(yesterday.end.getTime(), start.getTime(), "yesterday ends where today starts");
});

test("day ranges survive a daylight-saving change (23-hour day)", () => {
  // Berlin springs forward on 2026-03-29.
  const { start, end } = dayRangeInZone(new Date("2026-03-29T12:00:00Z"), "Europe/Berlin");
  assert.equal(start.toISOString(), "2026-03-28T23:00:00.000Z");
  assert.equal(end.toISOString(), "2026-03-29T22:00:00.000Z");
});

test("orders waiting to ship: oldest first, late after the threshold", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const orders = [
    { id: "a", updatedAt: new Date(now.getTime() - 2 * H) },
    { id: "b", updatedAt: new Date(now.getTime() - 1 * H) },
  ];
  // b was confirmed 30h ago according to its history; a has no history (falls back to updatedAt).
  const confirmedAt = new Map([["b", new Date(now.getTime() - 30 * H)]]);
  const rows = classifyToShip(orders, confirmedAt, t, now);
  assert.deepEqual(rows.map((r) => [r.id, r.late]), [["b", true], ["a", false]]);
});

test("parcels with the courier are flagged after N days", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const rows = classifyInTransit(
    [{ id: "x", updatedAt: now }],
    new Map([["x", new Date(now.getTime() - 6 * D)]]),
    t,
    now,
  );
  assert.equal(rows[0].late, true);
});

test("new leads are flagged when nobody called within the limit", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(leadWaitingTooLong(new Date(now.getTime() - 59 * 60_000), t, now), false);
  assert.equal(leadWaitingTooLong(new Date(now.getTime() - 61 * 60_000), t, now), true);
});

test("packing list sums units per product", () => {
  assert.deepEqual(
    packingList([
      { productTitle: "ნათურა", quantity: 2 },
      { productTitle: "ჩანთა", quantity: 1 },
      { productTitle: "ნათურა", quantity: 3 },
      { productTitle: null, quantity: 1 },
    ]),
    [
      { title: "ნათურა", units: 5 },
      { title: "ჩანთა", units: 1 },
      { title: "უცნობი პროდუქტი", units: 1 },
    ],
  );
});

test("courier owes: total, overdue part and oldest delivery", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const owes = courierOwes(
    129,
    [
      { net: 50, outcomeAt: new Date(now.getTime() - 2 * D) },
      { net: 80, outcomeAt: new Date(now.getTime() - 9 * D) },
      // A refusal fee lowers the balance but is never "overdue money".
      { net: -1, outcomeAt: new Date(now.getTime() - 12 * D) },
    ],
    t,
    now,
  );
  assert.equal(owes.amount, 129, "amount is the courier ledger balance");
  assert.equal(owes.count, 3);
  assert.equal(owes.overdueAmount, 80);
  assert.equal(owes.overdueCount, 1);
  assert.equal(owes.oldestDeliveredAt?.getTime(), now.getTime() - 9 * D);
});

test("Today's courier amount equals the courier page balance (refusal fee included)", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const base = { cashCollected: null, actualPaidPrice: null, productCost: 10, quantity: 1, additionalCosts: 0, returnFee: 0 };
  const orders = [
    { ...base, status: "DELIVERED", expectedPrice: 50, cashCollected: 50, shippingFee: 6 },
    { ...base, status: "REFUSED", expectedPrice: 40, shippingFee: 6, returnFee: 1 },
  ];
  const ledger = courierBalance(orders, []);
  const owes = courierOwes(
    ledger.balance,
    orders.map((o) => ({ net: expectedTransfer(o, true), outcomeAt: now })),
    t,
    now,
  );
  assert.equal(ledger.balance, 43);
  assert.equal(owes.amount, ledger.balance);
});

test("age labels", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(ageLabel(new Date(now.getTime() - 20 * 60_000), now), "20 წთ");
  assert.equal(ageLabel(new Date(now.getTime() - 5 * H), now), "5 სთ");
  assert.equal(ageLabel(new Date(now.getTime() - 3 * D), now), "3 დღე");
});

test("an unanswered lead can log another unanswered try", () => {
  assert.equal(canMove("NO_ANSWER", "NO_ANSWER"), true);
});
