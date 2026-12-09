import { Prisma } from "@prisma-client";
import { enqueueConversion } from "@/lib/meta/outbox";
import { stockManager } from "@/services/inventory/stock-manager.service";

export async function confirmLead(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.OrderUpdateManyMutationInput = {},
) {
  // Compare-and-set locks the transition. Concurrent confirmations cannot create two purchases.
  const changed = await tx.order.updateMany({
    where: { id, type: "LEAD" },
    data: { ...data, type: "ORDER", status: "CONFIRMED" },
  });
  if (!changed.count) return false;
  const order = await tx.order.findUniqueOrThrow({ where: { id } });
  // Same stock rule as manually created orders: reserve tracked stock now so
  // shipping later converts a real reservation into a sale.
  if (order.productId && order.productTitle) {
    await stockManager.reserveStock(order.productId, order.productTitle, order.quantity, order.id, tx);
  }
  const occurredAt = new Date();
  await enqueueConversion(tx, order, "Purchase", occurredAt);
  return true;
}
