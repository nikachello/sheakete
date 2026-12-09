import { OrderStatus, StockMovementType } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { orderProductCost } from "@/lib/order-financials";
import { recordOrderEvent } from "./order-history";

/** Stages where the order is real, so its unit cost belongs in profit. */
const COSTED_STAGES: OrderStatus[] = [
  OrderStatus.CONFIRMED, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.REFUSED, OrderStatus.RETURNED,
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** productId → current average unit cost, for products with a known cost. */
export async function listUnitCosts(): Promise<Record<string, number>> {
  const rows = await prisma.stock.findMany({
    where: { averageCost: { gt: 0 } },
    select: { productId: true, averageCost: true },
  });
  return Object.fromEntries(rows.map((r) => [r.productId, round2(r.averageCost!)]));
}

export type CostFill = {
  id: string;
  customerName: string;
  productTitle: string | null;
  status: OrderStatus;
  cost: number;
  /** "shipment": the unit cost recorded when it left the warehouse; "average": today's stock average. */
  source: "shipment" | "average";
  /** Cost this adds to delivered orders' profit calculation. */
  profitImpact: number;
};

export type CostRepairPlan = {
  fills: CostFill[];
  /** Orders with no cost that can't be filled (untracked product / no purchase cost yet). */
  unknown: number;
};

/** Works out, without writing anything, which zero-cost orders can be filled and from where. */
export async function planCostRepair(): Promise<CostRepairPlan> {
  const orders = await prisma.order.findMany({
    where: { productCost: { lte: 0 }, productId: { not: null }, status: { in: COSTED_STAGES } },
    select: {
      id: true, customerName: true, productId: true, productTitle: true,
      status: true, quantity: true, deliveredQuantity: true, productCost: true,
    },
    orderBy: { createdAt: "asc" },
  });
  if (!orders.length) return { fills: [], unknown: 0 };

  const [sales, averages] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { orderId: { in: orders.map((o) => o.id) }, type: StockMovementType.SALE, unitCost: { gt: 0 } },
      select: { orderId: true, unitCost: true },
      orderBy: { createdAt: "asc" },
    }),
    listUnitCosts(),
  ]);
  const shipped = new Map<string, number>();
  for (const s of sales) if (s.orderId && !shipped.has(s.orderId)) shipped.set(s.orderId, round2(s.unitCost!));

  const fills: CostFill[] = [];
  let unknown = 0;
  for (const o of orders) {
    const fromShipment = shipped.get(o.id);
    const cost = fromShipment ?? averages[o.productId!];
    if (cost == null) { unknown++; continue; }
    fills.push({
      id: o.id, customerName: o.customerName, productTitle: o.productTitle, status: o.status,
      cost, source: fromShipment != null ? "shipment" : "average",
      profitImpact: o.status === OrderStatus.DELIVERED ? orderProductCost({ ...o, productCost: cost }) : 0,
    });
  }
  return { fills, unknown };
}

/**
 * Fills the planned costs. Each order is only touched if it still has no cost
 * (a cost typed meanwhile wins), and gets an EDITED history entry.
 */
export async function applyCostRepair(): Promise<number> {
  const { fills } = await planCostRepair();
  let done = 0;
  // Small transactions: a long list must not hit the interactive-transaction timeout.
  for (let i = 0; i < fills.length; i += 50) {
    const batch = fills.slice(i, i + 50);
    done += await prisma.$transaction(async (tx) => {
      let n = 0;
      for (const f of batch) {
        const updated = await tx.order.updateMany({
          where: { id: f.id, productCost: { lte: 0 } },
          data: { productCost: f.cost },
        });
        if (!updated.count) continue;
        await recordOrderEvent(tx, {
          orderId: f.id, kind: "EDITED", actor: "system",
          summary: f.source === "shipment"
            ? "თვითღირებულება შეივსო გაგზავნისას დაფიქსირებული ფასით"
            : "თვითღირებულება შეივსო მარაგის საშუალო ფასით",
          data: { changes: { productCost: [0, f.cost] } },
        });
        n++;
      }
      return n;
    }, { timeout: 30_000 });
  }
  return done;
}
