import {
  BankTransactionType,
  OrderStatus,
  OrderType,
  PaymentStatus,
  Prisma,
  StockMovementType,
  type Order,
} from "@prisma-client";
import { defaultCourierId } from "@/services/couriers/default-courier";
import { canMove, isLeadStage, STAGE_LABELS } from "@/lib/orders/stages";
import { enqueueConversion } from "@/lib/meta/outbox";
import { diffFields, type OrderActor, type OrderEventData } from "@/lib/orders/history";
import { formatMoney, recordOrderEvent } from "./order-history";

// The ONLY place that changes an order's stage. Every screen and action goes
// through changeStage / undoStage, so stock, money and Meta stay consistent.

type Tx = Prisma.TransactionClient;

export class StageError extends Error {}
/** The move isn't allowed from the order's current stage. */
export class StageNotAllowedError extends StageError {}
/** Someone else changed the order at the same moment. */
export class StageConflictError extends StageError {}

export interface OrderDetailsInput {
  customerName?: string;
  customerPhone?: string;
  city?: string;
  address?: string;
  courierLocationId?: string;
  parcelWeightKg?: number;
  expressDelivery?: boolean;
  productId?: string;
  productTitle?: string;
  comboDetails?: string;
  quantity?: number;
  expectedPrice?: number;
  productCost?: number;
  shippingFee?: number;
  additionalCosts?: number;
  notes?: string;
}

export type StageChange =
  | { to: "NO_ANSWER"; note?: string }
  | { to: "CALLBACK"; followUpAt: Date; note?: string }
  | { to: "CANCELLED"; reason?: string }
  | { to: "CONFIRMED"; details?: OrderDetailsInput }
  | { to: "SHIPPED"; courierId?: string }
  | { to: "DELIVERED"; deliveredQuantity?: number; cashCollected?: number }
  | { to: "REFUSED"; returnFee: number; reason?: string }
  | { to: "RETURNED"; returnFee?: number; reason?: string };

const label = (s: OrderStatus) => STAGE_LABELS[s];
const ORDER_TYPE_STAGES: readonly OrderStatus[] = ["CONFIRMED", "SHIPPED", "DELIVERED", "REFUSED", "RETURNED"];

function prependNote(existing: string | null, line: string | undefined) {
  const clean = line?.trim();
  if (!clean) return existing;
  return existing ? `${clean}\n\n${existing}` : clean;
}

function forwardData(order: Order, change: StageChange, now: Date): Prisma.OrderUncheckedUpdateManyInput {
  const data: Prisma.OrderUncheckedUpdateManyInput = {
    status: change.to,
    // Rescheduling a call-back keeps the original undo target.
    previousStatus: change.to === order.status ? order.previousStatus : order.status,
  };
  if (change.to !== "CALLBACK") data.followUpAt = null;

  switch (change.to) {
    case "NO_ANSWER":
      data.notes = prependNote(order.notes, change.note);
      break;
    case "CALLBACK":
      if (Number.isNaN(change.followUpAt.getTime())) throw new StageError("გადარეკვის დრო არასწორია");
      data.followUpAt = change.followUpAt;
      data.notes = prependNote(order.notes, change.note);
      break;
    case "CANCELLED":
      data.notes = prependNote(order.notes, change.reason && `გაუქმების მიზეზი: ${change.reason}`);
      break;
    case "CONFIRMED": {
      Object.assign(data, change.details ?? {});
      data.type = OrderType.ORDER;
      const price = change.details?.expectedPrice ?? order.expectedPrice;
      if (!(price > 0)) throw new StageError("დადასტურებისთვის საჭიროა ფასი 0-ზე მეტი");
      break;
    }
    case "SHIPPED":
      if (change.courierId) data.courierId = change.courierId;
      break;
    case "DELIVERED": {
      const kept = change.deliveredQuantity ?? order.quantity;
      if (!Number.isInteger(kept) || kept < 1 || kept > order.quantity) {
        throw new StageError(`მიტანილი რაოდენობა უნდა იყოს 1-დან ${order.quantity}-მდე`);
      }
      const partial = kept < order.quantity;
      const cash = change.cashCollected ?? (partial ? undefined : order.expectedPrice);
      if (cash === undefined || !Number.isFinite(cash) || cash < 0) {
        throw new StageError("ნაწილობრივი მიტანისას მიუთითეთ რეალურად გადახდილი თანხა");
      }
      data.deliveredAt = now;
      data.deliveredQuantity = partial ? kept : null;
      data.cashCollected = cash;
      // What the courier owes us: collected cash minus their fees.
      data.actualPaidPrice = cash - order.shippingFee - order.additionalCosts;
      data.paymentStatus = PaymentStatus.COLLECTED;
      break;
    }
    case "REFUSED":
      if (!Number.isFinite(change.returnFee) || change.returnFee < 0) throw new StageError("კურიერის საფასური არასწორია");
      data.refusedAt = now;
      data.returnFee = change.returnFee;
      break;
    case "RETURNED":
      data.returnedAt = now;
      if (change.returnFee !== undefined) {
        if (!Number.isFinite(change.returnFee) || change.returnFee < 0) throw new StageError("კურიერის საფასური არასწორია");
        data.returnFee = change.returnFee;
      }
      break;
  }
  return data;
}

function undoData(order: Order, back: OrderStatus): Prisma.OrderUncheckedUpdateManyInput {
  const data: Prisma.OrderUncheckedUpdateManyInput = { status: back, previousStatus: null };
  if (isLeadStage(back)) data.type = OrderType.LEAD;
  else if (ORDER_TYPE_STAGES.includes(back)) data.type = OrderType.ORDER;
  if (back !== "CALLBACK") data.followUpAt = null;

  switch (order.status) {
    case "DELIVERED":
      Object.assign(data, {
        deliveredAt: null, deliveredQuantity: null, cashCollected: null,
        actualPaidPrice: null, paymentStatus: PaymentStatus.AWAITING_COLLECTION,
      });
      break;
    case "REFUSED":
      Object.assign(data, { refusedAt: null, returnFee: 0 });
      break;
    case "RETURNED":
      Object.assign(data, { returnedAt: null, returnFee: 0 });
      break;
  }
  return data;
}

async function compareAndSet(tx: Tx, order: Order, data: Prisma.OrderUncheckedUpdateManyInput) {
  const changed = await tx.order.updateMany({
    where: { id: order.id, status: order.status, updatedAt: order.updatedAt },
    data,
  });
  if (!changed.count) throw new StageConflictError("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
  return tx.order.findUniqueOrThrow({ where: { id: order.id } });
}

async function load(tx: Tx, orderId: string) {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw new StageError("შეკვეთა ვერ მოიძებნა");
  return order;
}

// ─── History ──────────────────────────────────────────────────────────────

/** Human detail line + structured data for a stage change's history entry. */
function describeChange(before: Order, after: Order, change: StageChange): { summary?: string; data: OrderEventData } {
  switch (change.to) {
    case "NO_ANSWER":
      return { summary: change.note, data: {} };
    case "CALLBACK":
      return { summary: change.note, data: { followUpAt: change.followUpAt.toISOString() } };
    case "CANCELLED":
      return { summary: change.reason && `მიზეზი: ${change.reason}`, data: change.reason ? { reason: change.reason } : {} };
    case "CONFIRMED": {
      const changes = diffFields(before, after);
      return { data: Object.keys(changes).length ? { changes } : {} };
    }
    case "SHIPPED":
      return { data: {} };
    case "DELIVERED": {
      const kept = after.deliveredQuantity;
      const parts = [`გადაიხადა ${formatMoney(after.cashCollected ?? 0)}`];
      if (kept != null) parts.push(`დაიტოვა ${kept}/${after.quantity} ერთ.`);
      return { summary: parts.join(" · "), data: { amount: after.cashCollected ?? 0 } };
    }
    case "REFUSED":
      return {
        summary: [change.reason && `მიზეზი: ${change.reason}`, `კურიერის საფასური ${formatMoney(after.returnFee)}`].filter(Boolean).join(" · "),
        data: { amount: after.returnFee, ...(change.reason ? { reason: change.reason } : {}) },
      };
    case "RETURNED": {
      const refund = after.cashCollected ?? after.expectedPrice;
      return {
        summary: [
          change.reason && `მიზეზი: ${change.reason}`,
          `დაუბრუნდა მომხმარებელს ${formatMoney(refund)}`,
          `კურიერის საფასური ${formatMoney(after.returnFee)}`,
        ].filter(Boolean).join(" · "),
        data: { amount: refund, ...(change.reason ? { reason: change.reason } : {}) },
      };
    }
  }
}

/** Current average purchase cost of one unit from stock, or null if unknown. */
export async function stockUnitCost(tx: Tx, productId: string | null | undefined): Promise<number | null> {
  if (!productId) return null;
  const stock = await tx.stock.findUnique({ where: { productId }, select: { averageCost: true } });
  const cost = stock?.averageCost;
  return cost != null && cost > 0 ? Math.round(cost * 100) / 100 : null;
}

export async function changeStage(
  tx: Tx, orderId: string, change: StageChange, now = new Date(), actor: OrderActor = "admin",
): Promise<Order> {
  const order = await load(tx, orderId);
  if (!canMove(order.status, change.to)) {
    throw new StageNotAllowedError(`${label(order.status)} → ${label(change.to)} დაუშვებელია`);
  }
  if (change.to === "SHIPPED" && !change.courierId && !order.courierId) {
    // Handed to a courier: the default one unless chosen, so its account is complete.
    change = { ...change, courierId: await defaultCourierId(tx) };
  }
  if (change.to === "CONFIRMED") {
    // No cost entered → snapshot the stock's average cost now, so profit is
    // right and later purchases at another price don't rewrite this order.
    const cost = change.details?.productCost ?? order.productCost;
    if (!(cost > 0)) {
      const fromStock = await stockUnitCost(tx, change.details?.productId ?? order.productId);
      if (fromStock != null) change = { ...change, details: { ...change.details, productCost: fromStock } };
    }
  }
  const updated = await compareAndSet(tx, order, forwardData(order, change, now));
  await syncOrderStock(tx, updated);

  const { summary, data } = describeChange(order, updated, change);
  await recordOrderEvent(tx, {
    orderId, kind: "STAGE_CHANGED", actor, at: now,
    fromStatus: order.status, toStatus: updated.status, summary, data,
  });

  if (change.to === "CONFIRMED" && isLeadStage(order.status)) {
    await enqueueConversion(tx, updated, "Purchase", now);
  }
  if (change.to === "RETURNED" && order.status === "DELIVERED") {
    // Customer is refunded from the company bank account (one refund per order).
    const amount = updated.cashCollected ?? updated.expectedPrice;
    if (amount > 0) {
      await tx.bankTransaction.create({
        data: {
          amount, type: BankTransactionType.OUT, orderId,
          note: `თანხის დაბრუნება მომხმარებელს: ${updated.customerName} (${updated.productTitle ?? "შეკვეთა"})`,
        },
      });
    }
  }
  return updated;
}

/** One step back, reversing that step's stock and money effects. */
export async function undoStage(tx: Tx, orderId: string, actor: OrderActor = "admin"): Promise<Order> {
  const order = await load(tx, orderId);
  const back = order.previousStatus;
  if (!back) throw new StageNotAllowedError("უკან დასაბრუნებელი ნაბიჯი არ არის");
  if (order.remittanceId) {
    throw new StageError("შეკვეთა უკვე შედის კურიერის ჩარიცხვაში — უკან დაბრუნება შეუძლებელია");
  }
  const updated = await compareAndSet(tx, order, undoData(order, back));
  await syncOrderStock(tx, updated);

  await recordOrderEvent(tx, {
    orderId, kind: "STAGE_UNDONE", actor,
    fromStatus: order.status, toStatus: back,
    summary: order.status === "RETURNED" ? "მომხმარებლის თანხის დაბრუნება გაუქმდა" : null,
  });

  if (order.status === "RETURNED") {
    await tx.bankTransaction.deleteMany({ where: { orderId, type: BankTransactionType.OUT } });
  }
  if (order.status === "CONFIRMED" && isLeadStage(back)) {
    // Not sent yet → drop it, so a later confirmation creates a fresh event.
    await tx.metaConversionEvent.deleteMany({ where: { orderId, eventName: "Purchase", status: "PENDING" } });
  }
  return updated;
}

// ─── Stock ────────────────────────────────────────────────────────────────
// Each stage implies where the order's units should be. We compare that with
// what the order's movements already say and post only the difference, which
// makes undo, partial deliveries and repeats safe.

function desiredPosition(order: Order): { reserved: number; out: number } {
  switch (order.status) {
    case "CONFIRMED": return { reserved: order.quantity, out: 0 };
    case "SHIPPED": return { reserved: 0, out: order.quantity };
    case "DELIVERED": return { reserved: 0, out: order.deliveredQuantity ?? order.quantity };
    default: return { reserved: 0, out: 0 }; // leads, cancelled, refused, returned
  }
}

export async function syncOrderStock(tx: Tx, order: Order) {
  const movements = await tx.stockMovement.findMany({
    where: { orderId: order.id },
    select: { productId: true, productTitle: true, type: true, quantity: true },
  });
  // Orders that left the warehouse before their product was tracked have no
  // movements; don't invent stock changes for them after the fact.
  if (!movements.length && order.status !== "CONFIRMED" && order.status !== "SHIPPED") return;

  const positions = new Map<string, { title: string; reserved: number; out: number }>();
  const at = (productId: string, title: string) => {
    if (!positions.has(productId)) positions.set(productId, { title, reserved: 0, out: 0 });
    return positions.get(productId)!;
  };
  for (const m of movements) {
    const p = at(m.productId, m.productTitle);
    if (m.type === StockMovementType.RESERVATION || m.type === StockMovementType.RESERVATION_RELEASE) p.reserved -= m.quantity;
    if (m.type === StockMovementType.SALE || m.type === StockMovementType.RETURN) p.out -= m.quantity;
  }
  // A product changed on the order → the old product's position goes to zero.
  if (order.productId && order.productTitle) at(order.productId, order.productTitle);

  for (const [productId, current] of positions) {
    const target = productId === order.productId ? desiredPosition(order) : { reserved: 0, out: 0 };
    const outDelta = target.out - current.out;
    const reservedDelta = target.reserved - current.reserved;
    if (!outDelta && !reservedDelta) continue;

    const stock = await tx.stock.findUnique({ where: { productId } });
    if (!stock) continue; // untracked product

    const title = order.productTitle ?? current.title;
    // Units physically leaving (+) or coming back (−). Applied before reserving,
    // so stock that just came back can be reserved again.
    if (outDelta) {
      await tx.stockMovement.create({
        data: {
          productId, productTitle: title, orderId: order.id,
          quantity: -outDelta,
          type: outDelta > 0 ? StockMovementType.SALE : StockMovementType.RETURN,
          notes: outDelta > 0 ? `${label(order.status)}: გავიდა საწყობიდან` : `${label(order.status)}: დაბრუნდა საწყობში`,
          ...(outDelta > 0 && stock.averageCost != null
            ? { unitCost: stock.averageCost, totalCost: stock.averageCost * outDelta }
            : {}),
        },
      });
      await tx.stock.update({
        where: { productId },
        data: { quantityOnHand: { decrement: outDelta }, quantity: { decrement: outDelta } },
      });
    }

    if (reservedDelta > 0) {
      // Atomic check-and-reserve: concurrent confirmations cannot oversell.
      const ok = await tx.$executeRaw`
        UPDATE "Stock"
        SET "quantityReserved" = "quantityReserved" + ${reservedDelta}, "updatedAt" = NOW()
        WHERE "productId" = ${productId}
          AND "quantityOnHand" - "quantityReserved" >= ${reservedDelta}`;
      if (!ok) {
        const fresh = await tx.stock.findUnique({ where: { productId } });
        const available = fresh ? fresh.quantityOnHand - fresh.quantityReserved : 0;
        throw new StageError(`არასაკმარისი მარაგი (${title}). ხელმისაწვდომია: ${available}, საჭიროა: ${reservedDelta}`);
      }
    } else if (reservedDelta < 0) {
      // Never below zero: an order confirmed before its product was tracked
      // holds no reservation, so releasing it must not push the count negative.
      await tx.$executeRaw`
        UPDATE "Stock"
        SET "quantityReserved" = GREATEST(0, "quantityReserved" - ${-reservedDelta}), "updatedAt" = NOW()
        WHERE "productId" = ${productId}`;
    }
    if (reservedDelta) {
      await tx.stockMovement.create({
        data: {
          productId, productTitle: title, orderId: order.id, isReservation: true,
          quantity: -reservedDelta,
          type: reservedDelta > 0 ? StockMovementType.RESERVATION : StockMovementType.RESERVATION_RELEASE,
          notes: reservedDelta > 0 ? "მარაგი დარეზერვდა" : "რეზერვი გათავისუფლდა",
        },
      });
    }
  }
}
