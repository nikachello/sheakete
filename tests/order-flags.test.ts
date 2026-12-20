import assert from "node:assert/strict";
import { test } from "node:test";
import { leadMarks, orderFlags } from "../src/lib/order-flags";

const H = 3_600_000;
const D = 24 * H;
const now = new Date("2026-12-20T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const t = { shipWithinHours: 24, transitAlertDays: 5, remittanceAlertDays: 7, callWithinMinutes: 60 };
const order = (o: Partial<Parameters<typeof orderFlags>[0]>) =>
  ({ status: "CONFIRMED", updatedAt: now, deliveredAt: null, remittanceId: null, ...o }) as Parameters<typeof orderFlags>[0];
const kinds = (f: { kind: string }[]) => f.map((x) => x.kind);

test("confirmed order waiting past the limit is flagged to ship, by its confirmation time", () => {
  assert.deepEqual(kinds(orderFlags(order({}), { confirmedAt: ago(25 * H) }, t, now)), ["toShip"]);
  assert.deepEqual(kinds(orderFlags(order({}), { confirmedAt: ago(23 * H) }, t, now)), []);
  // No history: falls back to the last change.
  assert.deepEqual(kinds(orderFlags(order({ updatedAt: ago(2 * D) }), {}, t, now)), ["toShip"]);
});

test("parcel with the courier past the limit is late, and says for how long", () => {
  const flags = orderFlags(order({ status: "SHIPPED" }), { shippedAt: ago(6 * D) }, t, now);
  assert.deepEqual(kinds(flags), ["late"]);
  assert.equal(flags[0].label, "6 დღე გზაში");
  assert.deepEqual(kinds(orderFlags(order({ status: "SHIPPED" }), { shippedAt: ago(4 * D) }, t, now)), []);
});

test("delivered and not in any courier transfer past the limit is unpaid", () => {
  assert.deepEqual(kinds(orderFlags(order({ status: "DELIVERED", deliveredAt: ago(8 * D) }), {}, t, now)), ["unpaid"]);
  assert.deepEqual(kinds(orderFlags(order({ status: "DELIVERED", deliveredAt: ago(8 * D), remittanceId: "r1" }), {}, t, now)), []);
  assert.deepEqual(kinds(orderFlags(order({ status: "DELIVERED", deliveredAt: ago(3 * D) }), {}, t, now)), []);
});

test("finished orders are never flagged", () => {
  for (const status of ["REFUSED", "RETURNED", "CANCELLED"] as const) {
    assert.deepEqual(orderFlags(order({ status, updatedAt: ago(60 * D) }), {}, t, now), []);
  }
});

test("lead marks: waiting for a first call, and missed two or more calls", () => {
  assert.deepEqual(kinds(leadMarks({ status: "PENDING", createdAt: ago(2 * H) }, 0, t, now)), ["waiting"]);
  assert.deepEqual(kinds(leadMarks({ status: "PENDING", createdAt: ago(30 * 60_000) }, 0, t, now)), []);
  assert.deepEqual(kinds(leadMarks({ status: "NO_ANSWER", createdAt: ago(2 * D) }, 1, t, now)), []);
  const marks = leadMarks({ status: "NO_ANSWER", createdAt: ago(2 * D) }, 3, t, now);
  assert.deepEqual(kinds(marks), ["noAnswer"]);
  assert.equal(marks[0].label, "3× არ უპასუხა");
  assert.deepEqual(leadMarks({ status: "CANCELLED", createdAt: ago(2 * D) }, 3, t, now), []);
});
