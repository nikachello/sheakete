import assert from "node:assert/strict";
import { test } from "node:test";
import type { Order } from "../prisma/generated/prisma/client";
import {
  changeStage,
  undoStage,
  StageError,
  StageNotAllowedError,
} from "../src/services/orders/order-engine";
import { failedDeliveryCost, orderProductCost } from "../src/lib/order-financials";
import { diffFields } from "../src/lib/orders/history";
import { deleteOrder, editOrder } from "../src/services/orders/order-edit";
import { StageConflictError } from "../src/services/orders/order-engine";

// In-memory stand-in for the Prisma transaction client: just enough of the
// API the order engine uses, so stage moves can be checked end to end.
type Movement = { productId: string; productTitle: string; orderId: string; type: string; quantity: number };
type OrderEventRow = { kind: string; fromStatus: string | null; toStatus: string | null; actor: string; summary: string | null; data: unknown };
type StockRow = { productId: string; quantityOnHand: number; quantity: number; quantityReserved: number; averageCost: number | null };

function fakeDb(order: Partial<Order>, stock: Partial<StockRow> | null) {
  let clock = 1;
  const state = {
    order: {
      id: "o1", status: "PENDING", type: "LEAD", previousStatus: null, quantity: 3, deliveredQuantity: null,
      expectedPrice: 90, cashCollected: null, actualPaidPrice: null, shippingFee: 6, additionalCosts: 0,
      returnFee: 0, productCost: 12, productId: "p1", productTitle: "Lamp", customerName: "Test", notes: null,
      remittanceId: null, followUpAt: null, updatedAt: new Date(clock),
      ...order,
    } as unknown as Order,
    stock: stock
      ? { productId: "p1", quantityOnHand: 10, quantity: 10, quantityReserved: 0, averageCost: 12, ...stock }
      : null,
    movements: [] as Movement[],
    bank: [] as { amount: number; type: string; orderId?: string; remittanceId?: string }[],
    // One remittance "r1" that, besides this order, holds others worth `otherNet`.
    remittance: { id: "r1", totalAmount: 0, otherNet: 0 },
    events: [] as OrderEventRow[],
    meta: 0,
    deleted: false,
  };

  const applyNumber = (current: number, v: unknown) =>
    typeof v === "object" && v && "decrement" in v ? current - (v as { decrement: number }).decrement
      : typeof v === "object" && v && "increment" in v ? current + (v as { increment: number }).increment
        : (v as number);

  const tx = {
    order: {
      findUnique: async () => ({ ...state.order }),
      findUniqueOrThrow: async () => ({ ...state.order }),
      updateMany: async ({ where, data }: { where: Partial<Order>; data: Record<string, unknown> }) => {
        if ((where.status !== undefined && where.status !== state.order.status) || where.updatedAt?.getTime() !== state.order.updatedAt.getTime()) {
          return { count: 0 };
        }
        state.order = { ...state.order, ...data, updatedAt: new Date(++clock) } as Order;
        return { count: 1 };
      },
      deleteMany: async ({ where }: { where: { updatedAt: Date } }) => {
        if (state.deleted || where.updatedAt.getTime() !== state.order.updatedAt.getTime()) return { count: 0 };
        state.deleted = true;
        return { count: 1 };
      },
      aggregate: async () => ({
        _sum: { actualPaidPrice: state.remittance.otherNet + (state.order.remittanceId ? state.order.actualPaidPrice ?? 0 : 0) },
      }),
    },
    remittance: {
      findUniqueOrThrow: async () => ({ ...state.remittance }),
      update: async ({ data }: { data: { totalAmount: number } }) => {
        state.remittance.totalAmount = data.totalAmount;
        return state.remittance;
      },
    },
    stockMovement: {
      findMany: async () => state.movements.map((m) => ({ ...m })),
      create: async ({ data }: { data: Movement }) => { state.movements.push(data); return data; },
      deleteMany: async () => { const n = state.movements.length; state.movements = []; return { count: n }; },
    },
    stock: {
      findUnique: async () => (state.stock ? { ...state.stock } : null),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        const s = state.stock as unknown as Record<string, number>;
        for (const [k, v] of Object.entries(data)) s[k] = applyNumber(s[k], v);
        return state.stock;
      },
    },
    $executeRaw: async (strings: TemplateStringsArray, delta: number) => {
      const s = state.stock!;
      if (strings.join("?").includes("GREATEST")) {
        // Release: never below zero.
        s.quantityReserved = Math.max(0, s.quantityReserved - delta);
        return 1;
      }
      if (s.quantityOnHand - s.quantityReserved < delta) return 0;
      s.quantityReserved += delta;
      return 1;
    },
    bankTransaction: {
      create: async ({ data }: { data: { amount: number; type: string; orderId: string } }) => { state.bank.push(data); return data; },
      deleteMany: async () => { const n = state.bank.length; state.bank = []; return { count: n }; },
      updateMany: async ({ where, data }: { where: { orderId?: string; remittanceId?: string; type: string; NOT?: { amount: number } }; data: { amount: number } }) => {
        const hits = state.bank.filter((b) =>
          b.type === where.type &&
          (where.orderId === undefined || b.orderId === where.orderId) &&
          (where.remittanceId === undefined || b.remittanceId === where.remittanceId) &&
          (where.NOT === undefined || b.amount !== where.NOT.amount));
        for (const b of hits) b.amount = data.amount;
        return { count: hits.length };
      },
    },
    orderEvent: {
      create: async ({ data }: { data: OrderEventRow }) => { state.events.push(data); return data; },
    },
    courier: {
      findFirst: async () => ({ id: "c1" }),
    },
    metaConversionEvent: {
      upsert: async () => { state.meta++; return {}; },
      deleteMany: async () => { const n = state.meta; state.meta = 0; return { count: n }; },
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { state, tx: tx as any };
}

test("confirm reserves, ship takes out, partial delivery brings the rest back", async () => {
  const { state, tx } = fakeDb({}, {});

  await changeStage(tx, "o1", { to: "CONFIRMED" });
  assert.equal(state.stock!.quantityReserved, 3);
  assert.equal(state.order.type, "ORDER");

  await changeStage(tx, "o1", { to: "SHIPPED" });
  assert.deepEqual(
    { onHand: state.stock!.quantityOnHand, reserved: state.stock!.quantityReserved },
    { onHand: 7, reserved: 0 },
  );

  await changeStage(tx, "o1", { to: "DELIVERED", deliveredQuantity: 2, cashCollected: 60 });
  assert.equal(state.stock!.quantityOnHand, 8, "the refused unit is back on the shelf");
  assert.equal(state.order.deliveredQuantity, 2);
  assert.equal(state.order.actualPaidPrice, 54, "courier owes collected minus shipping");
  assert.equal(orderProductCost(state.order), 24, "only the kept units are costed");

  // Undo puts all three units back out with the courier.
  await undoStage(tx, "o1");
  assert.equal(state.order.status, "SHIPPED");
  assert.equal(state.order.cashCollected, null);
  assert.equal(state.stock!.quantityOnHand, 7);

  // Every step left a history entry, in order.
  assert.deepEqual(
    state.events.map((e) => `${e.kind}:${e.fromStatus}->${e.toStatus}`),
    [
      "STAGE_CHANGED:PENDING->CONFIRMED",
      "STAGE_CHANGED:CONFIRMED->SHIPPED",
      "STAGE_CHANGED:SHIPPED->DELIVERED",
      "STAGE_UNDONE:DELIVERED->SHIPPED",
    ],
  );
  assert.match(state.events[2].summary!, /60\.00 ₾ · დაიტოვა 2\/3/);
});

test("call-back time is stored as data, not baked into text", async () => {
  const { state, tx } = fakeDb({}, null);
  const at = new Date("2026-12-12T07:00:00Z");
  await changeStage(tx, "o1", { to: "CALLBACK", followUpAt: at, note: "evening" });
  assert.deepEqual(state.events[0].data, { followUpAt: at.toISOString() });
  assert.equal(state.events[0].summary, "evening");
});

test("confirming with edited details logs the before/after of each field", async () => {
  const { state, tx } = fakeDb({}, null);
  await changeStage(tx, "o1", { to: "CONFIRMED", details: { expectedPrice: 80, city: "Batumi" } });
  assert.deepEqual(state.events[0].data, {
    changes: { city: [null, "Batumi"], expectedPrice: [90, 80] },
  });
});

test("a failed move writes no history", async () => {
  const { state, tx } = fakeDb({}, null);
  await assert.rejects(changeStage(tx, "o1", { to: "SHIPPED" }));
  assert.equal(state.events.length, 0);
});

test("diffFields ignores untouched and unchanged fields", () => {
  assert.deepEqual(
    diffFields({ customerName: "Ana", customerPhone: "555", city: null }, { customerName: "Ana", city: undefined, expectedPrice: 5 }),
    { expectedPrice: [null, 5] },
  );
});

test("refused at the door returns stock and records the courier fee", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await changeStage(tx, "o1", { to: "SHIPPED" });
  await changeStage(tx, "o1", { to: "REFUSED", returnFee: 5 });

  assert.equal(state.stock!.quantityOnHand, 10);
  assert.equal(state.stock!.quantityReserved, 0);
  assert.equal(state.order.returnFee, 5);
  assert.equal(failedDeliveryCost(state.order), 5);
  assert.equal(state.bank.length, 0, "nothing was paid, so nothing is refunded");
});

test("delivered then returned refunds the customer from the bank; undo removes it", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await changeStage(tx, "o1", { to: "SHIPPED" });
  await changeStage(tx, "o1", { to: "DELIVERED" });
  await changeStage(tx, "o1", { to: "RETURNED", returnFee: 4 });

  assert.equal(state.stock!.quantityOnHand, 10);
  assert.deepEqual(state.bank.map((b) => b.amount), [90]);
  assert.equal(failedDeliveryCost(state.order), 6 + 0 + 4, "lost delivery + return fee");

  await undoStage(tx, "o1");
  assert.equal(state.order.status, "DELIVERED");
  assert.equal(state.bank.length, 0);
  assert.equal(state.stock!.quantityOnHand, 7);
});

test("cannot confirm more than is in stock", async () => {
  const { state, tx } = fakeDb({ quantity: 3 }, { quantityOnHand: 2, quantity: 2 });
  await assert.rejects(changeStage(tx, "o1", { to: "CONFIRMED" }), StageError);
  assert.equal(state.stock!.quantityReserved, 0);
});

test("illegal jumps and undo after remittance are blocked", async () => {
  const { tx } = fakeDb({}, {});
  await assert.rejects(changeStage(tx, "o1", { to: "DELIVERED" }), StageNotAllowedError);

  const settled = fakeDb({ status: "DELIVERED", previousStatus: "SHIPPED", remittanceId: "r1" } as Partial<Order>, {});
  await assert.rejects(undoStage(settled.tx, "o1"), StageError);
});

test("untracked products move through stages without touching stock", async () => {
  const { state, tx } = fakeDb({}, null);
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await changeStage(tx, "o1", { to: "SHIPPED" });
  await changeStage(tx, "o1", { to: "DELIVERED" });
  assert.equal(state.order.status, "DELIVERED");
  assert.equal(state.movements.length, 0);
});

// ── Editing after the fact ──

async function deliveredOrder(extra: Partial<Order> = {}) {
  const db = fakeDb(extra, {});
  await changeStage(db.tx, "o1", { to: "CONFIRMED" });
  await changeStage(db.tx, "o1", { to: "SHIPPED" });
  await changeStage(db.tx, "o1", { to: "DELIVERED" });
  return db;
}

test("fixing the delivery fee on a delivered order recomputes the courier's net", async () => {
  const { state, tx } = await deliveredOrder();
  assert.equal(state.order.actualPaidPrice, 84);

  await editOrder(tx, "o1", { shippingFee: 8 }, state.order.updatedAt);
  assert.equal(state.order.shippingFee, 8);
  assert.equal(state.order.actualPaidPrice, 82);
  const last = state.events.at(-1)!;
  assert.equal(last.kind, "EDITED");
  assert.deepEqual(last.data, { changes: { shippingFee: [6, 8], actualPaidPrice: [84, 82] } });
});

test("editing a settled order leaves the money that actually moved alone", async () => {
  const { state, tx } = await deliveredOrder();
  state.order = { ...state.order, remittanceId: "r1" } as Order;
  state.remittance = { id: "r1", totalAmount: 134, otherNet: 50 };
  state.bank.push({ amount: 134, type: "IN", remittanceId: "r1" });

  await editOrder(tx, "o1", { shippingFee: 7, additionalCosts: 2 }, state.order.updatedAt);
  assert.equal(state.order.actualPaidPrice, 81);
  assert.equal(state.remittance.totalAmount, 134, "the transfer is a fact");
  assert.deepEqual(state.bank.map((b) => b.amount), [134]);

  // ...and its courier can't be swapped any more.
  await assert.rejects(editOrder(tx, "o1", { courierId: "c2" }, state.order.updatedAt), StageError);
});

test("shipping assigns the default courier unless one is chosen", async () => {
  const a = fakeDb({}, null);
  await changeStage(a.tx, "o1", { to: "CONFIRMED" });
  await changeStage(a.tx, "o1", { to: "SHIPPED" });
  assert.equal((a.state.order as Order & { courierId: string }).courierId, "c1");

  const b = fakeDb({}, null);
  await changeStage(b.tx, "o1", { to: "CONFIRMED" });
  await changeStage(b.tx, "o1", { to: "SHIPPED", courierId: "c9" });
  assert.equal((b.state.order as Order & { courierId: string }).courierId, "c9");
});

test("changing quantity on a shipped order moves stock by the difference", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await changeStage(tx, "o1", { to: "SHIPPED" });
  assert.equal(state.stock!.quantityOnHand, 7);

  await editOrder(tx, "o1", { quantity: 2, expectedPrice: 60 }, state.order.updatedAt);
  assert.equal(state.stock!.quantityOnHand, 8, "one unit was never actually sent");
});

test("a returned order's refund follows the corrected payment", async () => {
  const { state, tx } = await deliveredOrder();
  await changeStage(tx, "o1", { to: "RETURNED", returnFee: 4 });
  assert.deepEqual(state.bank.map((b) => b.amount), [90]);

  await editOrder(tx, "o1", { cashCollected: 85 }, state.order.updatedAt);
  assert.deepEqual(state.bank.map((b) => b.amount), [85]);
});

test("stage-specific fields are refused on the wrong stage", async () => {
  const { state, tx } = fakeDb({}, null);
  await assert.rejects(editOrder(tx, "o1", { cashCollected: 10 }, state.order.updatedAt), StageError);
  await assert.rejects(editOrder(tx, "o1", { returnFee: 3 }, state.order.updatedAt), StageError);
  await assert.rejects(editOrder(tx, "o1", { expectedPrice: 0 }, state.order.updatedAt), StageError);
  assert.equal(state.events.length, 0);
});

test("an edit based on a stale copy of the order is rejected", async () => {
  const { state, tx } = fakeDb({}, null);
  const seen = state.order.updatedAt;
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await assert.rejects(editOrder(tx, "o1", { notes: "x" }, seen), StageConflictError);
  assert.equal(state.order.notes, null);
});

test("an edit that changes nothing writes no history", async () => {
  const { state, tx } = fakeDb({}, null);
  await editOrder(tx, "o1", { customerName: "Test", expectedPrice: 90 }, state.order.updatedAt);
  assert.equal(state.events.length, 0);
});

// ── Deleting a mistaken order ──

test("deleting a shipped order puts the units back and leaves no trace in stock", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await changeStage(tx, "o1", { to: "SHIPPED" });
  assert.equal(state.stock!.quantityOnHand, 7);

  await deleteOrder(tx, "o1", state.order.updatedAt);
  assert.equal(state.deleted, true);
  assert.deepEqual(
    { onHand: state.stock!.quantityOnHand, reserved: state.stock!.quantityReserved },
    { onHand: 10, reserved: 0 },
  );
  assert.equal(state.movements.length, 0);
});

test("deleting a confirmed order releases its reservation", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await deleteOrder(tx, "o1", state.order.updatedAt);
  assert.equal(state.stock!.quantityReserved, 0);
  assert.equal(state.stock!.quantityOnHand, 10);
});

test("deleting a returned order drops its refund record", async () => {
  const { state, tx } = await deliveredOrder();
  await changeStage(tx, "o1", { to: "RETURNED", returnFee: 4 });
  await deleteOrder(tx, "o1", state.order.updatedAt);
  assert.equal(state.bank.length, 0);
  assert.equal(state.stock!.quantityOnHand, 10);
});

test("a remitted or stale order cannot be deleted", async () => {
  const remitted = await deliveredOrder({ remittanceId: "r1" } as Partial<Order>);
  await assert.rejects(deleteOrder(remitted.tx, "o1", remitted.state.order.updatedAt), StageError);
  assert.equal(remitted.state.deleted, false);

  const { state, tx } = fakeDb({}, null);
  const seen = state.order.updatedAt;
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  await assert.rejects(deleteOrder(tx, "o1", seen), StageConflictError);
  assert.equal(state.deleted, false);
});

// ── Unit cost snapshot at confirmation ──

test("confirming without a cost takes the stock's average cost and logs it", async () => {
  const { state, tx } = fakeDb({ productCost: 0 }, { averageCost: 12.4567 });
  await changeStage(tx, "o1", { to: "CONFIRMED", details: { productCost: 0 } });
  assert.equal(state.order.productCost, 12.46);
  assert.deepEqual(state.events[0].data, { changes: { productCost: [0, 12.46] } });
});

test("a typed cost wins over the stock average", async () => {
  const { state, tx } = fakeDb({ productCost: 0 }, { averageCost: 12 });
  await changeStage(tx, "o1", { to: "CONFIRMED", details: { productCost: 9 } });
  assert.equal(state.order.productCost, 9);
});

test("untracked products keep a zero cost", async () => {
  const { state, tx } = fakeDb({ productCost: 0 }, null);
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  assert.equal(state.order.productCost, 0);
});

test("releasing a reservation the counter never held does not go below zero", async () => {
  const { state, tx } = fakeDb({}, {});
  await changeStage(tx, "o1", { to: "CONFIRMED" });
  // The counter drifted (e.g. reset while the order was confirmed).
  state.stock!.quantityReserved = 0;
  await changeStage(tx, "o1", { to: "SHIPPED" });
  assert.equal(state.stock!.quantityReserved, 0);
  assert.equal(state.stock!.quantityOnHand, 7);
});
