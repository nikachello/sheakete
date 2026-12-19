import { OrderStatus, OrderType, type Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { countReasons } from "@/lib/orders/cancel-reasons";
import { confirmationRate } from "@/lib/lead-pulse";
import { INCOMING_LEADS } from "@/lib/test-leads";

// Leads that came in (typed in or from the site): confirmed ones keep their
// submissionId after their type flips to ORDER.
// Test leads ("TEST …") are left out, so trying the site does not move the rate.
const incoming: Prisma.OrderWhereInput = INCOMING_LEADS;

/** Reason recorded on a cancel event: structured first, then the summary line. */
function reasonOf(data: Prisma.JsonValue, summary: string | null): string | null {
  if (data && typeof data === "object" && !Array.isArray(data) && typeof data.reason === "string") return data.reason;
  const m = summary?.match(/^მიზეზი:\s*(.+)$/);
  return m ? m[1] : null;
}

/**
 * What happened to the leads that came in during a period (the last `days`
 * days, or `start` inclusive to `end` exclusive): how many were confirmed,
 * cancelled, still open, and why they were lost.
 */
export async function getLeadOutcomes(period: number | { start: Date; end: Date } = 30, now = new Date()) {
  const range = typeof period === "number"
    ? { start: new Date(now.getTime() - period * 24 * 3_600_000), end: now }
    : period;
  const days = typeof period === "number" ? period : Math.max(1, Math.round((range.end.getTime() - range.start.getTime()) / 86_400_000));
  const leads = await prisma.order.findMany({
    where: { ...incoming, createdAt: { gte: range.start, lt: range.end } },
    select: { id: true, type: true, status: true },
  });

  const cancelledIds = leads.filter((l) => l.status === OrderStatus.CANCELLED).map((l) => l.id);
  const confirmed = leads.filter((l) => l.type === OrderType.ORDER && l.status !== OrderStatus.CANCELLED).length;
  const cancelled = cancelledIds.length;

  const events = cancelledIds.length
    ? await prisma.orderEvent.findMany({
        where: { orderId: { in: cancelledIds }, kind: "STAGE_CHANGED", toStatus: OrderStatus.CANCELLED },
        orderBy: { createdAt: "asc" },
        select: { orderId: true, data: true, summary: true },
      })
    : [];
  // Ascending, so the latest cancel of each lead wins.
  const reasonById = new Map(events.map((e) => [e.orderId, reasonOf(e.data, e.summary)]));

  return {
    days,
    total: leads.length,
    confirmed,
    cancelled,
    open: leads.length - confirmed - cancelled,
    rate: confirmationRate(confirmed, cancelled),
    reasons: countReasons(cancelledIds.map((id) => reasonById.get(id) ?? null)),
  };
}

export type LeadOutcomes = Awaited<ReturnType<typeof getLeadOutcomes>>;
