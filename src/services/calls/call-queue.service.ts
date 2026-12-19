import { OrderStatus, OrderType } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { buildCallQueue } from "@/lib/call-queue";
import { getSettings } from "@/services/settings/settings.service";

/** The call queue, plus what the caller needs to know about the first lead. */
export async function getCallQueue(now = new Date()) {
  const settings = await getSettings();
  const leads = await prisma.order.findMany({
    where: {
      type: OrderType.LEAD,
      status: { in: [OrderStatus.PENDING, OrderStatus.NO_ANSWER, OrderStatus.CALLBACK] },
    },
    take: 500,
  });
  const queue = buildCallQueue(leads, now, settings.noAnswerRetryMinutes);
  const current = queue.due[0]?.lead ?? null;

  const [tries, samePhone] = current
    ? await Promise.all([
        prisma.orderEvent.count({
          where: { orderId: current.id, kind: "STAGE_CHANGED", toStatus: OrderStatus.NO_ANSWER },
        }),
        // Same number ordered before (or twice now): the caller should know.
        prisma.order.findMany({
          where: { customerPhone: current.customerPhone, id: { not: current.id } },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, createdAt: true, status: true, productTitle: true },
        }),
      ])
    : [0, []];

  return { now, settings, queue, current, tries, samePhone };
}
