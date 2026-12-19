import { OrderStatus, OrderType, type Order } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { dayRangeInZone } from "@/lib/time";
import {
  classifyInTransit,
  classifyToShip,
  courierOwes,
  packingList,
  type TodayThresholds,
} from "@/lib/today";
import { getSettings } from "@/services/settings/settings.service";
import { courierAccounts } from "@/services/couriers/settlement.service";
import { stockManager } from "@/services/inventory/stock-manager.service";
import type { StockAlert } from "@/types/stock.types";

const LIST_LIMIT = 100;

/** Latest time each order entered `status`, from the order history. */
async function enteredAt(orderIds: string[], status: OrderStatus): Promise<Map<string, Date>> {
  if (!orderIds.length) return new Map();
  const events = await prisma.orderEvent.findMany({
    where: { orderId: { in: orderIds }, kind: "STAGE_CHANGED", toStatus: status },
    orderBy: { createdAt: "asc" },
    select: { orderId: true, createdAt: true },
  });
  // Ascending, so later events overwrite earlier ones (re-entered after undo).
  return new Map(events.map((e) => [e.orderId, e.createdAt]));
}

/** How many unanswered calls each lead has had (one history entry per try). */
async function noAnswerTries(orderIds: string[]): Promise<Map<string, number>> {
  if (!orderIds.length) return new Map();
  const rows = await prisma.orderEvent.groupBy({
    by: ["orderId"],
    where: { orderId: { in: orderIds }, kind: "STAGE_CHANGED", toStatus: OrderStatus.NO_ANSWER },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.orderId, r._count._all]));
}

export async function getToday(now = new Date()) {
  const settings = await getSettings();
  const t: TodayThresholds = settings;
  const today = dayRangeInZone(now, settings.timeZone);
  const yesterday = dayRangeInZone(now, settings.timeZone, -1);
  const incoming = { OR: [{ type: OrderType.LEAD }, { submissionId: { not: null } }] };

  const [
    callbacksDue, callbacksLater, newLeads, noAnswer,
    toShip, inTransit, accounts,
    leadsToday, leadsYesterday, movesToday, stock,
  ] = await Promise.all([
    prisma.order.findMany({
      where: { status: OrderStatus.CALLBACK, OR: [{ followUpAt: { lt: today.end } }, { followUpAt: null }] },
      orderBy: { followUpAt: "asc" },
      take: LIST_LIMIT,
    }),
    prisma.order.count({ where: { status: OrderStatus.CALLBACK, followUpAt: { gte: today.end } } }),
    prisma.order.findMany({
      where: { status: OrderStatus.PENDING, type: OrderType.LEAD },
      orderBy: { createdAt: "asc" }, // longest waiting first
      take: LIST_LIMIT,
    }),
    prisma.order.findMany({
      where: { status: OrderStatus.NO_ANSWER },
      orderBy: { updatedAt: "asc" },
      take: LIST_LIMIT,
    }),
    prisma.order.findMany({ where: { status: OrderStatus.CONFIRMED }, take: 500 }),
    prisma.order.findMany({ where: { status: OrderStatus.SHIPPED }, take: 500 }),
    // The courier ledger is the one source for what couriers owe us.
    courierAccounts(),
    prisma.order.count({ where: { ...incoming, createdAt: { gte: today.start, lt: today.end } } }),
    prisma.order.count({ where: { ...incoming, createdAt: { gte: yesterday.start, lt: yesterday.end } } }),
    prisma.orderEvent.groupBy({
      by: ["toStatus"],
      where: { kind: "STAGE_CHANGED", createdAt: { gte: today.start, lt: today.end } },
      _count: { _all: true },
    }),
    // Stock is helpful but not essential: never let it break the page.
    stockManager.getLowStockAlerts().catch((e): StockAlert[] => {
      console.error("Today: stock alerts failed", e);
      return [];
    }),
  ]);

  const [confirmedAt, shippedAt, tries] = await Promise.all([
    enteredAt(toShip.map((o) => o.id), OrderStatus.CONFIRMED),
    enteredAt(inTransit.map((o) => o.id), OrderStatus.SHIPPED),
    noAnswerTries(noAnswer.map((o) => o.id)),
  ]);
  const moved = (s: OrderStatus) => movesToday.find((m) => m.toStatus === s)?._count._all ?? 0;

  return {
    now,
    thresholds: t,
    calls: {
      due: callbacksDue,
      later: callbacksLater,
      newLeads,
      // Rows without history (older than the history log) count as one try.
      noAnswer: noAnswer.map((o) => ({ ...o, tries: Math.max(1, tries.get(o.id) ?? 0) })),
    },
    ship: {
      orders: classifyToShip<Order>(toShip, confirmedAt, t, now),
      packing: packingList(toShip),
    },
    transit: classifyInTransit<Order>(inTransit, shippedAt, t, now),
    money: courierOwes(
      accounts.reduce((sum, a) => sum + a.balance.balance, 0),
      accounts.flatMap((a) => a.unsettled.map((o) => ({
        net: o.net,
        outcomeAt: o.deliveredAt ?? o.refusedAt ?? o.returnedAt ?? o.updatedAt,
      }))),
      t,
      now,
    ),
    pulse: {
      leadsToday,
      leadsYesterday,
      confirmed: moved(OrderStatus.CONFIRMED),
      shipped: moved(OrderStatus.SHIPPED),
      delivered: moved(OrderStatus.DELIVERED),
      refused: moved(OrderStatus.REFUSED),
    },
    stock: stock.filter((a) => a.severity !== "INFO"),
  };
}

export type TodayData = Awaited<ReturnType<typeof getToday>>;
