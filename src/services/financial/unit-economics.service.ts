import { OrderStatus, SettlementDirection } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { failedDeliveryCost } from "@/lib/order-financials";
import type { PeriodFinancials } from "@/types/financial.types";
import {
  breakEven, cashCycle, outcomesBy, perOrderBreakdown, repeatBuyers, stockTurnover,
  type BreakEven, type CashCycle, type GroupOutcome, type OrderBreakdown, type RepeatBuyers, type StockTurnover,
} from "@/lib/unit-economics";

export interface UnitEconomics {
  perOrder: OrderBreakdown | null;
  breakEven: BreakEven;
  /** Delivered vs came-back parcels by city and by courier, worst first. */
  byCity: GroupOutcome[];
  byCourier: GroupOutcome[];
  cashCycle: CashCycle;
  stock: StockTurnover;
  repeat: RepeatBuyers;
}

/** The period's unit economics. `start` inclusive, `end` exclusive. */
export async function getUnitEconomics(input: {
  start: Date;
  end: Date;
  financials: PeriodFinancials;
  leads: number;
  /** Stock on the shelf plus parcels out with couriers, at cost. */
  stockValue: number;
}): Promise<UnitEconomics> {
  const { start, end, financials: f } = input;
  const range = { gte: start, lt: end };
  const periodDays = (end.getTime() - start.getTime()) / 86_400_000;

  const [outcomes, paid] = await Promise.all([
    // Every parcel whose outcome (delivered, refused, returned) falls in the period.
    prisma.order.findMany({
      where: {
        OR: [
          { status: OrderStatus.DELIVERED, deliveredAt: range },
          { status: OrderStatus.REFUSED, refusedAt: range },
          { status: OrderStatus.RETURNED, returnedAt: range },
        ],
      },
      orderBy: { deliveredAt: "asc" },
      select: {
        status: true, city: true, customerPhone: true, returnFee: true, shippingFee: true, additionalCosts: true,
        courier: { select: { name: true } },
      },
    }),
    // Orders whose money arrived in the period, with when they left and were delivered.
    prisma.order.findMany({
      where: { remittance: { direction: SettlementDirection.FROM_COURIER, dateReceived: range } },
      select: {
        deliveredAt: true,
        remittance: { select: { dateReceived: true } },
        events: {
          where: { kind: "STAGE_CHANGED", toStatus: OrderStatus.SHIPPED },
          orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true },
        },
      },
    }),
  ]);

  const deliveredPhones = outcomes.filter((o) => o.status === OrderStatus.DELIVERED).map((o) => o.customerPhone);
  const earlier = deliveredPhones.length
    ? await prisma.order.findMany({
        where: { status: OrderStatus.DELIVERED, deliveredAt: { lt: start }, customerPhone: { in: deliveredPhones } },
        distinct: ["customerPhone"],
        select: { customerPhone: true },
      })
    : [];

  const rows = outcomes.map((o) => ({
    city: o.city, courier: o.courier?.name,
    failed: o.status !== OrderStatus.DELIVERED,
    lost: failedDeliveryCost(o),
  }));

  return {
    perOrder: perOrderBreakdown(f),
    breakEven: breakEven(f, input.leads, periodDays),
    byCity: outcomesBy(rows.map((r) => ({ key: r.city, failed: r.failed, lost: r.lost }))),
    byCourier: outcomesBy(rows.map((r) => ({ key: r.courier, failed: r.failed, lost: r.lost }))),
    cashCycle: cashCycle(paid.flatMap((o) => o.remittance
      ? [{ shippedAt: o.events[0]?.createdAt ?? null, deliveredAt: o.deliveredAt, paidAt: o.remittance.dateReceived }]
      : [])),
    stock: stockTurnover(input.stockValue, f.productCosts, periodDays),
    repeat: repeatBuyers(deliveredPhones, new Set(earlier.map((o) => o.customerPhone))),
  };
}
