"use server";

import { prisma } from "@/lib/prisma";
import { requireAccess, requireAdmin } from "@/lib/admin-auth";
import { audit } from "@/services/staff/audit.service";
import { scheduleConversions } from "@/lib/meta/outbox";
import {
  changeStage,
  syncOrderStock,
  stockUnitCost,
  undoStage,
} from "@/services/orders/order-engine";
import { recordOrderEvent } from "@/services/orders/order-history";
import { deleteOrder, editOrder } from "@/services/orders/order-edit";
import { normalizePhone } from "@/lib/meta/payload";
import {
  createOrderSchema,
  orderEditSchema,
  stageChangeSchema,
} from "@/validations/order.validation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendShippedSms } from "@/services/sms/sms.service";
import {
  OrderStatus,
  OrderType,
  PaymentStatus,
  type OrderEventKind,
} from "@prisma-client";
import type { OrderEventData } from "@/lib/orders/history";
import z from "zod";
import { monthRangeInZone } from "@/lib/time";
import { getSettings } from "@/services/settings/settings.service";
import { courierAccounts } from "@/services/couriers/settlement.service";

type FieldError = {
  field: string;
  message: string;
};

type ActionResult = { success: true } | { success: false; error: string };

function revalidateOrders() {
  revalidatePath("/admin/orders");
  revalidatePath("/admin/leads");
  revalidatePath("/admin/today");
  revalidatePath("/admin/calls");
  revalidatePath("/admin/stocks");
  revalidatePath("/admin/finances");
  revalidatePath("/admin/remittances");
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof z.ZodError) return "არასწორი მონაცემები";
  return error instanceof Error ? error.message : fallback;
}

export async function createOrder(rawData: unknown) {
  try {
    const viewer = await requireAccess("orders");
    const data = createOrderSchema.parse(rawData);

    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          city: data.city,
          address: data.address,
          courierLocationId: data.courierLocationId,
          parcelWeightKg: data.parcelWeightKg,
          expressDelivery: data.expressDelivery ?? false,
          productId: data.productId,
          productTitle: data.productTitle,
          comboDetails: data.comboDetails,
          quantity: data.quantity,
          expectedPrice: data.expectedPrice,
          productCost: data.productCost > 0 ? data.productCost : (await stockUnitCost(tx, data.productId)) ?? 0,
          shippingFee: data.shippingFee,
          additionalCosts: data.additionalCosts,
          notes: data.notes,
          type: OrderType.ORDER,
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.AWAITING_COLLECTION,
        },
      });
      // Same stock rule as every other confirmation (reserves tracked stock).
      await syncOrderStock(tx, newOrder);
      await recordOrderEvent(tx, {
        orderId: newOrder.id, kind: "CREATED", actor: viewer.name,
        toStatus: newOrder.status, at: newOrder.createdAt, summary: "შეკვეთა შეიქმნა ხელით",
      });
      return newOrder;
    });

    revalidateOrders();
    return { success: true, order };
  } catch (error) {
    console.error("Failed to create order:", error);

    if (error instanceof z.ZodError) {
      const fieldErrors: FieldError[] = error.issues.map((err) => ({
        field: err.path.join("."),
        message: err.message,
      }));
      return { success: false, errors: fieldErrors };
    }

    return { success: false, error: errorMessage(error, "შეკვეთა ვერ შეიქმნა") };
  }
}

/** Move an order (or lead) to another stage through the order engine. */
export async function changeOrderStage(
  orderId: string,
  rawChange: unknown
): Promise<ActionResult> {
  try {
    const viewer = await requireAccess("orders");
    z.string().uuid().parse(orderId);
    const change = stageChangeSchema.parse(rawChange);
    await prisma.$transaction((tx) => changeStage(tx, orderId, change, new Date(), viewer.name));
    if (change.to === OrderStatus.CONFIRMED) scheduleConversions(orderId);
    // "Shipped" SMS after the change is saved; a failed SMS can't undo it.
    if (change.to === OrderStatus.SHIPPED) after(() => sendShippedSms([orderId], viewer.name));
    revalidateOrders();
    return { success: true };
  } catch (error) {
    console.error("Failed to change order stage:", error);
    return { success: false, error: errorMessage(error, "სტატუსი ვერ შეიცვალა") };
  }
}

/**
 * Mark several confirmed orders as handed to the courier. Each order moves in
 * its own transaction, so one that cannot move (already shipped, cancelled
 * meanwhile, no stock) does not hold back the rest.
 */
export async function shipOrders(rawIds: unknown): Promise<
  { success: true; shipped: number; failed: { id: string; error: string }[] } | { success: false; error: string }
> {
  try {
    const viewer = await requireAccess("orders");
    const ids = z.array(z.string().uuid()).min(1).max(200).parse(rawIds);
    let shipped = 0;
    const failed: { id: string; error: string }[] = [];
    for (const id of ids) {
      try {
        await prisma.$transaction((tx) => changeStage(tx, id, { to: OrderStatus.SHIPPED }, new Date(), viewer.name));
        shipped++;
      } catch (error) {
        failed.push({ id, error: errorMessage(error, "სტატუსი ვერ შეიცვალა") });
      }
    }
    // "Shipped" SMS to every order that moved; the orders are already saved.
    const failedIds = new Set(failed.map((f) => f.id));
    after(() => sendShippedSms(ids.filter((id) => !failedIds.has(id)), viewer.name));
    revalidateOrders();
    return { success: true, shipped, failed };
  } catch (error) {
    console.error("Failed to ship orders:", error);
    return { success: false, error: errorMessage(error, "შეკვეთები ვერ მოინიშნა გაგზავნილად") };
  }
}

/**
 * Correct an order at any stage (e.g. a wrong delivery fee after delivery).
 * `seenUpdatedAt` is the order version the form was opened on.
 */
export async function updateOrder(
  orderId: string,
  rawEdit: unknown,
  seenUpdatedAt: string | Date
): Promise<ActionResult> {
  try {
    const viewer = await requireAccess("orders");
    z.string().uuid().parse(orderId);
    const edit = orderEditSchema.parse(rawEdit);
    if (edit.customerPhone) {
      // Same normalisation as everywhere else; Meta hashing relies on it.
      edit.customerPhone = normalizePhone(edit.customerPhone);
    }
    const seen = z.coerce.date().parse(seenUpdatedAt);
    await prisma.$transaction((tx) => editOrder(tx, orderId, edit, seen, viewer.name));
    revalidateOrders();
    return { success: true };
  } catch (error) {
    console.error("Failed to edit order:", error);
    return { success: false, error: errorMessage(error, "შეკვეთა ვერ შეინახა") };
  }
}

/** Permanently remove an order entered by mistake (stock is put back). */
export async function removeOrder(orderId: string, seenUpdatedAt: string | Date): Promise<ActionResult> {
  try {
    const viewer = await requireAccess("orders");
    z.string().uuid().parse(orderId);
    const seen = z.coerce.date().parse(seenUpdatedAt);
    const removed = await prisma.$transaction((tx) => deleteOrder(tx, orderId, seen));
    // History is deleted with the order; keep a trace in the server log.
    console.info("Order deleted:", JSON.stringify(removed));
    await audit(viewer, "წაშალა შეკვეთა");
    revalidateOrders();
    return { success: true };
  } catch (error) {
    console.error("Failed to delete order:", error);
    return { success: false, error: errorMessage(error, "შეკვეთა ვერ წაიშალა") };
  }
}

/** Undo the last stage change, reversing its stock and money effects. */
export async function undoOrderStage(orderId: string): Promise<ActionResult> {
  try {
    const viewer = await requireAccess("orders");
    z.string().uuid().parse(orderId);
    await prisma.$transaction((tx) => undoStage(tx, orderId, viewer.name));
    revalidateOrders();
    return { success: true };
  } catch (error) {
    console.error("Failed to undo order stage:", error);
    return { success: false, error: errorMessage(error, "უკან დაბრუნება ვერ მოხერხდა") };
  }
}

export type OrderHistoryEntry = {
  id: string;
  createdAt: string;
  kind: OrderEventKind;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  actor: string;
  summary: string | null;
  data: OrderEventData | null;
};

/** Oldest-first timeline of one order (or lead). */
export async function getOrderHistory(
  orderId: string
): Promise<{ success: true; data: OrderHistoryEntry[] } | { success: false; error: string }> {
  try {
    await requireAdmin();
    z.string().uuid().parse(orderId);
    const events = await prisma.orderEvent.findMany({
      where: { orderId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return {
      success: true,
      data: events.map((e) => ({
        id: e.id,
        createdAt: e.createdAt.toISOString(),
        kind: e.kind,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        actor: e.actor,
        summary: e.summary,
        data: (e.data as OrderEventData | null) ?? null,
      })),
    };
  } catch (error) {
    console.error("Failed to load order history:", error);
    return { success: false, error: errorMessage(error, "ისტორია ვერ ჩაიტვირთა") };
  }
}

export async function getOrders() {
  try {
    await requireAdmin();
    const orders = await prisma.order.findMany({
      where: {
        type: OrderType.ORDER,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return { success: true, data: orders };
  } catch (error) {
    console.error("Failed to get orders:", error);
    return { success: false, error: "შეკვეთები ვერ ჩაიტვირთა" };
  }
}

export async function getOrdersStats() {
  try {
    await requireAdmin();
    const { start: monthStart } = monthRangeInZone(new Date(), (await getSettings()).timeZone);

    const [
      readyToShip,
      readyToShipValue,
      inTransit,
      awaitingPayment,
      thisMonthDelivered,
    ] = await Promise.all([
      prisma.order.count({
        where: {
          type: OrderType.ORDER,
          status: OrderStatus.CONFIRMED,
        },
      }),
      prisma.order.aggregate({
        where: {
          type: OrderType.ORDER,
          status: OrderStatus.CONFIRMED,
        },
        _sum: { expectedPrice: true },
      }),
      prisma.order.count({
        where: {
          type: OrderType.ORDER,
          status: OrderStatus.SHIPPED,
        },
      }),
      // Same number as the courier page and Today: the courier ledger balance.
      courierAccounts(),
      prisma.order.count({
        where: {
          type: OrderType.ORDER,
          status: OrderStatus.DELIVERED,
          deliveredAt: { gte: monthStart },
        },
      }),
    ]);

    return {
      success: true,
      data: {
        readyToShip: {
          count: readyToShip,
          value: readyToShipValue._sum.expectedPrice || 0,
        },
        inTransit: {
          count: inTransit,
        },
        awaitingPayment: {
          amount: Math.round(awaitingPayment.reduce((s, a) => s + a.balance.balance, 0) * 100) / 100,
          count: awaitingPayment.reduce((s, a) => s + a.unsettled.length, 0),
        },
        thisMonthDelivered,
      },
    };
  } catch (error) {
    console.error("Failed to get orders stats:", error);
    return { success: false, error: "Failed to fetch stats" };
  }
}
