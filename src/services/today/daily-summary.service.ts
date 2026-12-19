import { OrderStatus } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { getToday } from "@/services/today/today.service";
import { getSettings } from "@/services/settings/settings.service";
import { dayRangeInZone } from "@/lib/time";
import { INCOMING_LEADS } from "@/lib/test-leads";
import { orderGrossRevenue } from "@/lib/order-financials";
import { unitTotals } from "@/lib/units";
import { formatDate } from "@/lib/format-date";
import type { DailySummary } from "@/lib/telegram";

/** Yesterday's results and today's to-do list, the same numbers the Today page shows. */
export async function getDailySummary(now = new Date()): Promise<DailySummary> {
  const { timeZone } = await getSettings();
  const y = dayRangeInZone(now, timeZone, -1);
  const range = { gte: y.start, lt: y.end };
  const [today, leads, moves, delivered] = await Promise.all([
    getToday(now),
    prisma.order.count({ where: { ...INCOMING_LEADS, createdAt: range } }),
    prisma.orderEvent.groupBy({
      by: ["toStatus"],
      where: { kind: "STAGE_CHANGED", createdAt: range },
      _count: { _all: true },
    }),
    prisma.order.findMany({ where: { status: OrderStatus.DELIVERED, deliveredAt: range } }),
  ]);
  const moved = (s: OrderStatus) => moves.find((m) => m.toStatus === s)?._count._all ?? 0;
  return {
    date: formatDate(now),
    yesterday: {
      leads,
      confirmed: moved(OrderStatus.CONFIRMED),
      delivered: delivered.length,
      units: unitTotals(delivered).units,
      refused: moved(OrderStatus.REFUSED) + moved(OrderStatus.RETURNED),
      revenue: delivered.reduce((sum, o) => sum + orderGrossRevenue(o), 0),
    },
    toCall: today.calls.due.length + today.calls.newLeads.length + today.calls.noAnswer.length,
    callbacksDue: today.calls.due.length,
    toShip: today.ship.orders.length,
    toShipLate: today.ship.orders.filter((o) => o.late).length,
    inTransit: today.transit.length,
    inTransitLate: today.transit.filter((o) => o.late).length,
    courierOwes: Math.max(0, today.money.amount),
    courierOverdue: today.money.overdueAmount,
    stockAlerts: today.stock.map((a) => `${a.productTitle}: დარჩა ${a.quantityAvailable}`),
  };
}
