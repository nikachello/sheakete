import { Prisma, type OrderEventKind, type OrderStatus } from "@prisma-client";
import type { OrderActor, OrderEventData } from "@/lib/orders/history";

type Tx = Prisma.TransactionClient;

export interface OrderEventInput {
  orderId: string;
  kind: OrderEventKind;
  actor: OrderActor;
  fromStatus?: OrderStatus | null;
  toStatus?: OrderStatus | null;
  summary?: string | null;
  data?: OrderEventData;
  at?: Date;
}

const hasContent = (data?: OrderEventData) => !!data && Object.keys(data).length > 0;

/**
 * Append one entry to an order's history. Always call it with the same
 * transaction client as the change it describes, so both commit or neither.
 */
export function recordOrderEvent(tx: Tx, e: OrderEventInput) {
  return tx.orderEvent.create({
    data: {
      orderId: e.orderId,
      kind: e.kind,
      actor: e.actor,
      fromStatus: e.fromStatus ?? null,
      toStatus: e.toStatus ?? null,
      summary: e.summary?.trim() || null,
      data: hasContent(e.data) ? (e.data as Prisma.InputJsonObject) : Prisma.DbNull,
      ...(e.at ? { createdAt: e.at } : {}),
    },
  });
}

export const formatMoney = (n: number) => `${n.toFixed(2)} ₾`;
