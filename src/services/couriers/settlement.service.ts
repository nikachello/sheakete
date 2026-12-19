import {
  BankTransactionType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  SettlementDirection,
} from "@prisma-client";
import { prisma } from "@/lib/prisma";
import {
  courierBalance,
  expectedTransfer,
  SETTLEABLE_STAGES,
  type LedgerOrder,
} from "@/lib/courier-account";
import { formatMoney } from "@/services/orders/order-history";
export { defaultCourierId } from "./default-courier";

export class SettlementError extends Error {}

const SETTLEABLE = SETTLEABLE_STAGES as unknown as OrderStatus[];

const LEDGER_FIELDS = {
  id: true, customerName: true, productTitle: true, status: true,
  expectedPrice: true, cashCollected: true, actualPaidPrice: true, productCost: true,
  quantity: true, deliveredQuantity: true, shippingFee: true, additionalCosts: true, returnFee: true,
  deliveredAt: true, refusedAt: true, returnedAt: true, updatedAt: true, remittanceId: true,
} satisfies Prisma.OrderSelect;

// ── Couriers ──

export async function listCouriers() {
  return prisma.courier.findMany({ orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
}

export async function saveCourier(input: {
  id?: string; name: string; active: boolean; deductsFees: boolean; isDefault: boolean;
}) {
  await prisma.$transaction(async (tx) => {
    if (input.isDefault && !input.active) throw new SettlementError("ძირითადი კურიერი აქტიური უნდა იყოს");
    // Exactly one default: setting one clears the others.
    if (input.isDefault) await tx.courier.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    const data = { name: input.name, active: input.active, deductsFees: input.deductsFees, isDefault: input.isDefault };
    if (input.id) {
      const current = await tx.courier.findUnique({ where: { id: input.id } });
      if (!current) throw new SettlementError("კურიერი ვერ მოიძებნა");
      if (current.isDefault && !input.isDefault) throw new SettlementError("ჯერ სხვა კურიერი გახადეთ ძირითადი");
      await tx.courier.update({ where: { id: input.id }, data });
    } else {
      await tx.courier.create({ data });
    }
  });
}

/** Orders a courier is accountable for (legacy rows without a courier belong to the default one). */
function courierOrders(courier: { id: string; isDefault: boolean }): Prisma.OrderWhereInput {
  return courier.isDefault ? { OR: [{ courierId: courier.id }, { courierId: null }] } : { courierId: courier.id };
}

// ── Accounts ──

export async function courierAccounts() {
  const couriers = await listCouriers();
  return Promise.all(couriers.map(async (c) => {
    const [orders, settlements, inTransit] = await Promise.all([
      prisma.order.findMany({
        where: { ...courierOrders(c), status: { in: SETTLEABLE } },
        select: LEDGER_FIELDS,
        orderBy: { updatedAt: "desc" },
      }),
      prisma.remittance.findMany({ where: { courierId: c.id }, select: { direction: true, totalAmount: true } }),
      prisma.order.aggregate({
        where: { ...courierOrders(c), status: OrderStatus.SHIPPED },
        _count: true, _sum: { expectedPrice: true },
      }),
    ]);
    const unsettled = orders
      .filter((o) => !o.remittanceId)
      .map((o) => ({
        ...o,
        net: expectedTransfer(o as LedgerOrder, true),
        gross: expectedTransfer(o as LedgerOrder, false),
      }));
    return {
      courier: c,
      balance: courierBalance(orders as LedgerOrder[], settlements),
      unsettled,
      inTransit: { count: inTransit._count, value: inTransit._sum.expectedPrice ?? 0 },
    };
  }));
}

export type CourierAccount = Awaited<ReturnType<typeof courierAccounts>>[number];

export async function listSettlements() {
  const rows = await prisma.remittance.findMany({
    include: {
      courier: { select: { name: true } },
      orders: { select: LEDGER_FIELDS },
    },
    orderBy: [{ dateReceived: "desc" }, { createdAt: "desc" }],
    take: 200,
  });
  return rows.map((r) => {
    const expected = r.direction === SettlementDirection.FROM_COURIER && r.orders.length
      ? Math.round(r.orders.reduce((s, o) => s + expectedTransfer(o as LedgerOrder, r.feesDeducted), 0) * 100) / 100
      : null;
    return {
      ...r,
      orders: r.orders.map((o) => ({
        ...o,
        net: expectedTransfer(o as LedgerOrder, true),
        gross: expectedTransfer(o as LedgerOrder, false),
      })),
      expected,
      gap: expected == null ? null : Math.round((r.totalAmount - expected) * 100) / 100,
    };
  });
}

export type SettlementView = Awaited<ReturnType<typeof listSettlements>>[number];

// ── Recording money ──

export interface SettlementInput {
  courierId: string;
  direction: SettlementDirection;
  amount: number;
  date: Date;
  feesDeducted: boolean;
  bankReference: string | null;
  notes: string | null;
  /** FROM_COURIER only: the orders this transfer covers. */
  orderIds: string[];
}

export async function createSettlement(input: SettlementInput, actor = "admin") {
  return prisma.$transaction(async (tx) => {
    const courier = await tx.courier.findUnique({ where: { id: input.courierId } });
    if (!courier) throw new SettlementError("კურიერი ვერ მოიძებნა");
    const from = input.direction === SettlementDirection.FROM_COURIER;
    const orderIds = from ? [...new Set(input.orderIds)] : [];

    const orders = orderIds.length
      ? await tx.order.findMany({
          where: { id: { in: orderIds }, ...courierOrders(courier), status: { in: SETTLEABLE }, remittanceId: null },
          select: LEDGER_FIELDS,
        })
      : [];
    if (orders.length !== orderIds.length) {
      throw new SettlementError("ზოგი შეკვეთა უკვე სხვა ჩარიცხვაშია ან სხვა კურიერისაა. განაახლეთ გვერდი.");
    }

    const settlement = await tx.remittance.create({
      data: {
        courierId: courier.id, direction: input.direction, feesDeducted: input.feesDeducted,
        totalAmount: input.amount, dateReceived: input.date,
        bankReference: input.bankReference, notes: input.notes,
      },
    });
    await tx.bankTransaction.create({
      data: {
        amount: input.amount,
        type: from ? BankTransactionType.IN : BankTransactionType.OUT,
        remittanceId: settlement.id,
        createdAt: input.date,
        note: `${from ? "ჩარიცხვა კურიერისგან" : "გადახდა კურიერს"}: ${courier.name}${input.bankReference ? ` · ${input.bankReference}` : ""}`,
      },
    });

    if (orders.length) {
      // Guarded: a concurrent settlement can't take the same orders twice.
      const linked = await tx.order.updateMany({
        where: { id: { in: orderIds }, remittanceId: null },
        data: { remittanceId: settlement.id },
      });
      if (linked.count !== orderIds.length) throw new SettlementError("შეკვეთები ერთდროულად შეიცვალა. სცადეთ თავიდან.");
      await tx.order.updateMany({
        where: { id: { in: orderIds }, paymentStatus: PaymentStatus.COLLECTED },
        data: { paymentStatus: PaymentStatus.SETTLED },
      });
      await tx.orderEvent.createMany({
        data: orders.map((o) => {
          const amount = expectedTransfer(o as LedgerOrder, input.feesDeducted);
          return {
            orderId: o.id, kind: "SETTLED" as const, actor,
            summary: `${courier.name}: ${formatMoney(amount)}${input.bankReference ? ` · ${input.bankReference}` : ""}`,
            data: { remittanceId: settlement.id, amount },
          };
        }),
      });
    }
    return settlement;
  });
}

export interface SettlementUpdate {
  id: string;
  amount: number;
  date: Date;
  feesDeducted: boolean;
  bankReference: string | null;
  notes: string | null;
  /** FROM_COURIER only: the full list of orders this transfer covers after the edit. */
  orderIds: string[];
}

/**
 * Corrects a recorded transfer or payment: its amount, date, reference and, for a transfer,
 * which orders it covers. Its bank record follows; removed orders become unsettled again.
 */
export async function updateSettlement(input: SettlementUpdate, actor = "admin") {
  await prisma.$transaction(async (tx) => {
    const settlement = await tx.remittance.findUnique({
      where: { id: input.id },
      include: { courier: true, orders: { select: { id: true } } },
    });
    if (!settlement) throw new SettlementError("ჩანაწერი ვერ მოიძებნა");
    const from = settlement.direction === SettlementDirection.FROM_COURIER;
    const courierName = settlement.courier?.name ?? "კურიერი";

    await tx.remittance.update({
      where: { id: input.id },
      data: {
        totalAmount: input.amount, dateReceived: input.date, feesDeducted: from ? input.feesDeducted : false,
        bankReference: input.bankReference, notes: input.notes,
      },
    });
    await tx.bankTransaction.updateMany({
      where: { remittanceId: input.id },
      data: {
        amount: input.amount,
        createdAt: input.date,
        note: `${from ? "ჩარიცხვა კურიერისგან" : "გადახდა კურიერს"}: ${courierName}${input.bankReference ? ` · ${input.bankReference}` : ""}`,
      },
    });

    if (!from) return;
    const current = new Set(settlement.orders.map((o) => o.id));
    const wanted = new Set(input.orderIds);
    const removed = [...current].filter((id) => !wanted.has(id));
    const added = [...wanted].filter((id) => !current.has(id));
    const label = `${formatMoney(input.amount)}, ${input.date.toLocaleDateString("ka-GE")}`;

    if (removed.length) {
      await tx.order.updateMany({
        where: { id: { in: removed }, paymentStatus: PaymentStatus.SETTLED },
        data: { paymentStatus: PaymentStatus.COLLECTED },
      });
      await tx.order.updateMany({ where: { id: { in: removed }, remittanceId: input.id }, data: { remittanceId: null } });
      await tx.orderEvent.createMany({
        data: removed.map((orderId) => ({
          orderId, kind: "EDITED" as const, actor, summary: `ამოღებულია ჩარიცხვიდან (${label})`,
        })),
      });
    }

    if (added.length) {
      if (!settlement.courier) throw new SettlementError("ამ ჩანაწერს კურიერი არ აქვს");
      const orders = await tx.order.findMany({
        where: { id: { in: added }, ...courierOrders(settlement.courier), status: { in: SETTLEABLE }, remittanceId: null },
        select: LEDGER_FIELDS,
      });
      if (orders.length !== added.length) {
        throw new SettlementError("ზოგი შეკვეთა უკვე სხვა ჩარიცხვაშია ან სხვა კურიერისაა. განაახლეთ გვერდი.");
      }
      const linked = await tx.order.updateMany({
        where: { id: { in: added }, remittanceId: null },
        data: { remittanceId: input.id },
      });
      if (linked.count !== added.length) throw new SettlementError("შეკვეთები ერთდროულად შეიცვალა. სცადეთ თავიდან.");
      await tx.order.updateMany({
        where: { id: { in: added }, paymentStatus: PaymentStatus.COLLECTED },
        data: { paymentStatus: PaymentStatus.SETTLED },
      });
      await tx.orderEvent.createMany({
        data: orders.map((o) => {
          const amount = expectedTransfer(o as LedgerOrder, input.feesDeducted);
          return {
            orderId: o.id, kind: "SETTLED" as const, actor,
            summary: `${courierName}: ${formatMoney(amount)}${input.bankReference ? ` · ${input.bankReference}` : ""}`,
            data: { remittanceId: input.id, amount },
          };
        }),
      });
    }
  });
}

/** Removes a settlement entered by mistake: its bank record goes, its orders become unsettled again. */
export async function deleteSettlement(id: string, actor = "admin") {
  await prisma.$transaction(async (tx) => {
    const settlement = await tx.remittance.findUnique({ where: { id }, include: { orders: { select: { id: true } } } });
    if (!settlement) throw new SettlementError("ჩანაწერი ვერ მოიძებნა");
    const orderIds = settlement.orders.map((o) => o.id);
    if (orderIds.length) {
      await tx.order.updateMany({
        where: { id: { in: orderIds }, paymentStatus: PaymentStatus.SETTLED },
        data: { paymentStatus: PaymentStatus.COLLECTED },
      });
      await tx.order.updateMany({ where: { remittanceId: id }, data: { remittanceId: null } });
      await tx.orderEvent.createMany({
        data: orderIds.map((orderId) => ({
          orderId, kind: "EDITED" as const, actor,
          summary: `ამოღებულია ჩარიცხვიდან (${formatMoney(settlement.totalAmount)}, ${settlement.dateReceived.toLocaleDateString("ka-GE")})`,
        })),
      });
    }
    await tx.bankTransaction.deleteMany({ where: { remittanceId: id } });
    await tx.remittance.delete({ where: { id } });
  });
}
