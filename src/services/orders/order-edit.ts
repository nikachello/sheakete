import {
  BankTransactionType,
  OrderStatus,
  Prisma,
  type Order,
} from "@prisma-client";
import { diffFields, type OrderActor } from "@/lib/orders/history";
import { StageConflictError, StageError, syncOrderStock } from "./order-engine";
import { formatMoney, recordOrderEvent } from "./order-history";

type Tx = Prisma.TransactionClient;

/** Fields a person may correct on an order at any stage. Omitted = unchanged. */
export interface OrderEdit {
  customerName?: string;
  customerPhone?: string;
  city?: string | null;
  address?: string | null;
  courierLocationId?: string | null;
  parcelWeightKg?: number | null;
  expressDelivery?: boolean;
  productId?: string | null;
  productTitle?: string | null;
  comboDetails?: string | null;
  quantity?: number;
  expectedPrice?: number;
  productCost?: number;
  shippingFee?: number;
  additionalCosts?: number;
  notes?: string | null;
  /** DELIVERED / RETURNED only: what the customer actually paid. */
  cashCollected?: number;
  /** DELIVERED only: units kept; null or = quantity means all of them. */
  deliveredQuantity?: number | null;
  /** REFUSED / RETURNED only: the courier's charge for the parcel coming back. */
  returnFee?: number;
}

const PAID_STAGES: readonly OrderStatus[] = [OrderStatus.DELIVERED, OrderStatus.RETURNED];
const RETURN_FEE_STAGES: readonly OrderStatus[] = [OrderStatus.REFUSED, OrderStatus.RETURNED];

/** Turns the edit into an update, enforcing what each stage allows. */
function buildUpdate(before: Order, edit: OrderEdit): Prisma.OrderUpdateManyMutationInput {
  const { cashCollected, deliveredQuantity, returnFee, ...plain } = edit;
  const data: Prisma.OrderUpdateManyMutationInput = { ...plain };
  const quantity = edit.quantity ?? before.quantity;

  if (before.status === OrderStatus.DELIVERED) {
    let kept = deliveredQuantity !== undefined ? deliveredQuantity : before.deliveredQuantity;
    if (kept != null && (!Number.isInteger(kept) || kept < 1 || kept > quantity)) {
      throw new StageError(`დატოვებული რაოდენობა უნდა იყოს 1-დან ${quantity}-მდე`);
    }
    if (kept === quantity) kept = null; // all units kept = not a partial delivery
    data.deliveredQuantity = kept;
  } else if (deliveredQuantity != null) {
    throw new StageError("დატოვებული რაოდენობა მხოლოდ მიტანილ შეკვეთაზე იცვლება");
  }

  if (PAID_STAGES.includes(before.status)) {
    const cash = cashCollected ?? before.cashCollected;
    if (cash != null) {
      // The courier keeps its fees: what they owe us always follows the inputs.
      data.cashCollected = cash;
      data.actualPaidPrice =
        cash - (edit.shippingFee ?? before.shippingFee) - (edit.additionalCosts ?? before.additionalCosts);
    }
  } else if (cashCollected !== undefined) {
    throw new StageError("გადახდილი თანხა მხოლოდ მიტანილ შეკვეთაზე იცვლება");
  }

  if (returnFee !== undefined) {
    if (!RETURN_FEE_STAGES.includes(before.status)) {
      throw new StageError("დაბრუნების საფასური მხოლოდ უარზე/დაბრუნებულზე იცვლება");
    }
    data.returnFee = returnFee;
  }

  if (edit.expectedPrice !== undefined && before.status !== OrderStatus.CANCELLED && !(edit.expectedPrice > 0)) {
    throw new StageError("ფასი უნდა იყოს 0-ზე მეტი");
  }
  return data;
}

/** A remittance's total (and its bank deposit) is the sum of its orders' nets. */
async function resyncRemittance(tx: Tx, remittanceId: string) {
  const sum = await tx.order.aggregate({ where: { remittanceId }, _sum: { actualPaidPrice: true } });
  const total = sum._sum.actualPaidPrice ?? 0;
  const before = await tx.remittance.findUniqueOrThrow({ where: { id: remittanceId }, select: { totalAmount: true } });
  await tx.remittance.update({ where: { id: remittanceId }, data: { totalAmount: total } });
  await tx.bankTransaction.updateMany({
    where: { remittanceId, type: BankTransactionType.IN },
    data: { amount: total },
  });
  return { from: before.totalAmount, to: total };
}

/**
 * Corrects an order at any stage, keeping everything derived from it in step:
 * the courier's net, stock, the remittance + bank deposit it belongs to, and
 * the customer refund of a returned order. Logged as one EDITED history entry.
 *
 * `expectedUpdatedAt` is the version the person was looking at: if the order
 * changed since, the edit is refused instead of silently overwriting.
 */
export async function editOrder(
  tx: Tx, orderId: string, edit: OrderEdit, expectedUpdatedAt: Date, actor: OrderActor = "admin",
): Promise<Order> {
  const before = await tx.order.findUnique({ where: { id: orderId } });
  if (!before) throw new StageError("შეკვეთა ვერ მოიძებნა");
  if (before.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
    throw new StageConflictError("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
  }

  const data = buildUpdate(before, edit);
  const changed = await tx.order.updateMany({ where: { id: orderId, updatedAt: before.updatedAt }, data });
  if (!changed.count) throw new StageConflictError("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
  const after = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

  // Quantity / product / kept-units changes move stock by the difference.
  await syncOrderStock(tx, after);

  const notes: string[] = [];
  if (after.remittanceId && after.actualPaidPrice !== before.actualPaidPrice) {
    const r = await resyncRemittance(tx, after.remittanceId);
    notes.push(`ჩარიცხვის ჯამი: ${formatMoney(r.from)} → ${formatMoney(r.to)}`);
  }
  if (after.status === OrderStatus.RETURNED) {
    const refund = after.cashCollected ?? after.expectedPrice;
    const updated = await tx.bankTransaction.updateMany({
      where: { orderId, type: BankTransactionType.OUT, NOT: { amount: refund } },
      data: { amount: refund },
    });
    if (updated.count) notes.push(`მომხმარებლის დაბრუნებული თანხა: ${formatMoney(refund)}`);
  }

  const changes = diffFields(before, after);
  if (Object.keys(changes).length) {
    await recordOrderEvent(tx, {
      orderId, kind: "EDITED", actor,
      summary: notes.join("\n") || null,
      data: { changes },
    });
  }
  return after;
}

/**
 * Removes an order entered by mistake as if it never existed: stock it holds
 * goes back (reservation released, shipped units returned to the shelf), its
 * stock movements and refund record are dropped, and history / pending Meta
 * events / line items go with it (cascade).
 *
 * Refused once the order is in a remittance: that deposit is real money, so
 * the remittance must not silently change. Meta events already sent cannot
 * be recalled.
 */
export async function deleteOrder(tx: Tx, orderId: string, expectedUpdatedAt: Date): Promise<Order> {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw new StageError("შეკვეთა ვერ მოიძებნა");
  if (order.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
    throw new StageConflictError("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
  }
  if (order.remittanceId) {
    throw new StageError("შეკვეთა უკვე ჩარიცხვაშია და ვერ წაიშლება. გამოიყენეთ რედაქტირება.");
  }

  // Bring stock to "this order holds nothing", then drop the now-netted movements.
  await syncOrderStock(tx, { ...order, status: OrderStatus.CANCELLED });
  await tx.stockMovement.deleteMany({ where: { orderId } });
  await tx.bankTransaction.deleteMany({ where: { orderId } });

  const removed = await tx.order.deleteMany({ where: { id: orderId, updatedAt: order.updatedAt } });
  if (!removed.count) throw new StageConflictError("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
  return order;
}
