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

// In-memory stand-in for the Prisma transaction client: just enough of the
// API the order engine uses, so stage moves can be checked end to end.
type Movement = { productId: string; productTitle: string; orderId: string; type: string; quantity: number };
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
    bank: [] as { amount: number; type: string; orderId: string }[],
    meta: 0,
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
        if (where.status !== state.order.status || where.updatedAt?.getTime() !== state.order.updatedAt.getTime()) {
          return { count: 0 };
        }
        state.order = { ...state.order, ...data, updatedAt: new Date(++clock) } as Order;
        return { count: 1 };
      },
    },
    stockMovement: {
      findMany: async () => state.movements.map((m) => ({ ...m })),
      create: async ({ data }: { data: Movement }) => { state.movements.push(data); return data; },
    },
    stock: {
      findUnique: async () => (state.stock ? { ...state.stock } : null),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        const s = state.stock as unknown as Record<string, number>;
        for (const [k, v] of Object.entries(data)) s[k] = applyNumber(s[k], v);
        return state.stock;
      },
    },
    $executeRaw: async (_strings: TemplateStringsArray, delta: number) => {
      const s = state.stock!;
      if (s.quantityOnHand - s.quantityReserved < delta) return 0;
      s.quantityReserved += delta;
      return 1;
    },
    bankTransaction: {
      create: async ({ data }: { data: { amount: number; type: string; orderId: string } }) => { state.bank.push(data); return data; },
      deleteMany: async () => { const n = state.bank.length; state.bank = []; return { count: n }; },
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
