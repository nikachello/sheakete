"use server";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { stockManager } from "@/services/inventory/stock-manager.service";
import {
  createOrderSchema,
  updateOrderStatusSchema,
} from "@/validations/order.validation";
import { ORDER_STATUS_TRANSITIONS } from "@/utils/orders/order-status";
import { revalidatePath } from "next/cache";
import {
  BankTransactionType,
  OrderStatus,
  OrderType,
  PaymentStatus,
  Prisma,
} from "@prisma-client";
import z from "zod";

type FieldError = {
  field: string;
  message: string;
};

export async function createOrder(rawData: unknown) {
  try {
    await requireAdmin();
    // Validate input with Zod
    const data = createOrderSchema.parse(rawData);

    // Execute in transaction
    const order = await prisma.$transaction(async (tx) => {
      // Create order
      const newOrder = await tx.order.create({
        data: {
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          city: data.city,
          address: data.address,
          productId: data.productId,
          productTitle: data.productTitle,
          comboDetails: data.comboDetails,
          quantity: data.quantity,
          expectedPrice: data.expectedPrice,
          productCost: data.productCost,
          shippingFee: data.shippingFee,
          additionalCosts: data.additionalCosts,
          notes: data.notes,
          type: OrderType.ORDER,
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.AWAITING_COLLECTION,
        },
      });

      // Reserve tracked stock (untracked products are skipped)
      if (data.productId && data.productTitle) {
        await stockManager.reserveStock(
          data.productId,
          data.productTitle,
          data.quantity,
          newOrder.id,
          tx
        );
      }

      return newOrder;
    });

    revalidatePath("/admin/orders");
    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/stocks");

    return { success: true, order };
  } catch (error) {
    console.error("Failed to create order:", error);

    // Handle Zod validation errors
    if (error instanceof z.ZodError) {
      const fieldErrors: FieldError[] = error.issues.map((err) => ({
        field: err.path.join("."),
        message: err.message,
      }));

      return {
        success: false,
        errors: fieldErrors,
      };
    }

    // Handle other errors
    if (error instanceof Error) {
      return {
        success: false,
        error: error.message,
      };
    }

    return {
      success: false,
      error: "Failed to create order",
    };
  }
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus
) {
  try {
    await requireAdmin();
    updateOrderStatusSchema.parse({ orderId, newStatus });

    // Status change and stock movements commit or fail together.
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });

      if (!order) {
        throw new Error("Order not found");
      }

      if (order.type !== OrderType.ORDER) {
        throw new Error("Cannot update status of a lead");
      }

      if (!ORDER_STATUS_TRANSITIONS[order.status].includes(newStatus)) {
        throw new Error(
          `სტატუსის შეცვლა ${order.status} → ${newStatus} დაუშვებელია`
        );
      }

      const now = new Date();
      const data: Prisma.OrderUpdateManyMutationInput = { status: newStatus };

      if (newStatus === OrderStatus.DELIVERED) {
        // cashCollected = gross paid by customer; actualPaidPrice = net the courier remits.
        data.deliveredAt = now;
        data.paymentStatus = PaymentStatus.COLLECTED;
        data.cashCollected = order.expectedPrice;
        data.actualPaidPrice =
          order.expectedPrice -
          (order.shippingFee || 0) -
          (order.additionalCosts || 0);
      }

      if (newStatus === OrderStatus.RETURNED) {
        data.returnedAt = now;
      }

      // Compare-and-set: a concurrent change to this order makes this one fail
      // instead of applying stock movements twice.
      const changed = await tx.order.updateMany({
        where: { id: orderId, status: order.status },
        data,
      });
      if (!changed.count) {
        throw new Error("შეკვეთა შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");
      }

      if (newStatus === OrderStatus.CANCELLED) {
        await stockManager.cancelReservation(orderId, tx);
      }

      // Returned after the customer paid: the company refunds them from the
      // bank account. The courier's remittance is unaffected (they still owe
      // the collected cash). Refused-at-door returns (SHIPPED → RETURNED) were
      // never paid, so nothing is refunded. orderId is unique: one refund max.
      if (
        newStatus === OrderStatus.RETURNED &&
        order.status === OrderStatus.DELIVERED
      ) {
        const refundAmount = order.cashCollected ?? order.expectedPrice;
        if (refundAmount > 0) {
          await tx.bankTransaction.create({
            data: {
              amount: refundAmount,
              type: BankTransactionType.OUT,
              orderId,
              note: `თანხის დაბრუნება მომხმარებელს: ${order.customerName} (${order.productTitle ?? "შეკვეთა"})`,
            },
          });
        }
      }

      if (order.productId && order.productTitle) {
        if (newStatus === OrderStatus.SHIPPED) {
          await stockManager.shipStock(
            order.productId,
            order.productTitle,
            order.quantity,
            orderId,
            tx
          );
        } else if (newStatus === OrderStatus.RETURNED) {
          await stockManager.processReturn(
            order.productId,
            order.productTitle,
            orderId,
            tx
          );
        }
      }
    });

    revalidatePath("/admin/orders");
    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/stocks");
    revalidatePath("/admin/finances");

    return { success: true };
  } catch (error) {
    console.error("Failed to update order status:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update status",
    };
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
    return { success: false, error: "Failed to fetch orders" };
  }
}

export async function getOrdersStats() {
  try {
    await requireAdmin();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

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
      prisma.order.aggregate({
        where: {
          type: OrderType.ORDER,
          paymentStatus: PaymentStatus.COLLECTED,
        },
        _sum: { actualPaidPrice: true },
        _count: { id: true },
      }),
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
          amount: awaitingPayment._sum.actualPaidPrice || 0,
          count: awaitingPayment._count.id,
        },
        thisMonthDelivered,
      },
    };
  } catch (error) {
    console.error("Failed to get orders stats:", error);
    return { success: false, error: "Failed to fetch stats" };
  }
}
