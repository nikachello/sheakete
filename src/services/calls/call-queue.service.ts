import { OrderStatus, OrderType } from "@prisma-client";
import { getCustomer } from "@/services/customers/customer.service";
import { prisma } from "@/lib/prisma";
import { buildCallQueue } from "@/lib/call-queue";
import { getSettings } from "@/services/settings/settings.service";

/**
 * The call queue, plus what the caller needs to know about the lead on the
 * card: the first one due, or the one picked from the list (`selectedId`),
 * as long as it is still waiting for a call.
 */
export async function getCallQueue(now = new Date(), selectedId?: string) {
  const settings = await getSettings();
  const leads = await prisma.order.findMany({
    where: {
      type: OrderType.LEAD,
      status: { in: [OrderStatus.PENDING, OrderStatus.NO_ANSWER, OrderStatus.CALLBACK] },
    },
    take: 500,
  });
  const queue = buildCallQueue(leads, now, settings.noAnswerRetryMinutes);
  const picked = selectedId ? [...queue.due, ...queue.later].find((q) => q.lead.id === selectedId) : undefined;
  const head = picked ?? queue.due[0] ?? null;
  const current = head?.lead ?? null;

  const [tries, samePhone] = current
    ? await Promise.all([
        prisma.orderEvent.count({
          where: { orderId: current.id, kind: "STAGE_CHANGED", toStatus: OrderStatus.NO_ANSWER },
        }),
        // Same number ordered before (or twice now): the caller should know.
        getCustomer(current.customerPhone),
      ])
    : [0, null];

  // Everything else this number ordered, however the number was typed.
  const others = samePhone?.orders.filter((o) => o.id !== current?.id).slice(0, 5) ?? [];
  return { now, settings, queue, head, current, tries, samePhone: others, standing: others.length > 0 ? samePhone!.summary.standing : null, customerKey: samePhone?.key ?? null };
}
