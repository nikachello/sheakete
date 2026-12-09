import {
  BankTransactionType,
  FounderLoanType,
  Payer,
  Prisma,
  PurchaseStatus,
  StockMovementType,
} from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/services/settings/settings.service";
import { listProductWeights } from "@/services/settings/courier.service";
import { allocate, averageAfterReceipt, averageAfterRemoval, purchaseTotals } from "@/lib/purchases";
import type { PurchaseData } from "@/validations/purchase.validation";

type Tx = Prisma.TransactionClient;

/** A rule of the purchase flow was broken; the message is for the user. */
export class PurchaseError extends Error {}

const OPEN: PurchaseStatus[] = [PurchaseStatus.ORDERED, PurchaseStatus.IN_TRANSIT];

async function unitWeights(): Promise<(productId: string) => number> {
  const [weights, settings] = await Promise.all([listProductWeights(), getSettings()]);
  return (productId) => weights[productId] ?? settings.defaultUnitWeightKg;
}

async function loadOpen(tx: Tx, id: string) {
  const purchase = await tx.purchase.findUnique({ where: { id }, include: { lines: true, costs: true } });
  if (!purchase) throw new PurchaseError("შესყიდვა ვერ მოიძებნა");
  return purchase;
}

// ── Reading ──

export async function listPurchases() {
  const [purchases, weightOf] = await Promise.all([
    prisma.purchase.findMany({
      include: {
        lines: { orderBy: { productTitle: "asc" } },
        costs: true,
        payments: { orderBy: { paidAt: "asc" } },
      },
      orderBy: { orderedAt: "desc" },
    }),
    unitWeights(),
  ]);
  return purchases.map((p) => {
    // Received batches show the costs fixed at receipt; open ones a live preview.
    const preview = allocate(
      p.lines.map((l) => ({ ...l, unitWeightKg: weightOf(l.productId) })),
      p.costs,
    );
    return {
      ...p,
      totals: purchaseTotals(p.lines, p.costs, p.payments),
      lines: p.lines.map((l, i) => ({
        ...l,
        unitWeightKg: weightOf(l.productId),
        extras: preview[i].extras,
        landedPreview: l.landedUnitCost ?? preview[i].landedUnitCost,
      })),
    };
  });
}

export type PurchaseView = Awaited<ReturnType<typeof listPurchases>>[number];

// ── Writing ──

/** Creates a batch, or replaces an open batch's details, lines and costs. */
export async function savePurchase(data: PurchaseData, id?: string) {
  return prisma.$transaction(async (tx) => {
    const fields = {
      supplier: data.supplier,
      shippingMode: data.shippingMode,
      orderedAt: data.orderedAt,
      expectedAt: data.expectedAt ?? null,
      notes: data.notes,
    };
    const lines = data.lines.map((l) => ({ ...l }));
    const costs = data.costs.filter((c) => c.amount > 0);

    if (!id) {
      return tx.purchase.create({
        data: { ...fields, lines: { create: lines }, costs: { create: costs } },
      });
    }
    const current = await loadOpen(tx, id);
    if (!OPEN.includes(current.status)) {
      throw new PurchaseError("მიღებული შესყიდვა ვერ შეიცვლება. ჯერ გააუქმეთ მიღება.");
    }
    await tx.purchaseLine.deleteMany({ where: { purchaseId: id } });
    await tx.purchaseCost.deleteMany({ where: { purchaseId: id } });
    return tx.purchase.update({
      where: { id },
      data: { ...fields, lines: { create: lines }, costs: { create: costs } },
    });
  });
}

export async function setInTransit(id: string, inTransit: boolean) {
  const updated = await prisma.purchase.updateMany({
    where: { id, status: inTransit ? PurchaseStatus.ORDERED : PurchaseStatus.IN_TRANSIT },
    data: { status: inTransit ? PurchaseStatus.IN_TRANSIT : PurchaseStatus.ORDERED },
  });
  if (!updated.count) throw new PurchaseError("სტატუსი უკვე შეცვლილია. განაახლეთ გვერდი.");
}

/** Only a batch that never arrived and was never paid can disappear. */
export async function deletePurchase(id: string) {
  await prisma.$transaction(async (tx) => {
    const p = await tx.purchase.findUnique({ where: { id }, include: { _count: { select: { payments: true } } } });
    if (!p) throw new PurchaseError("შესყიდვა ვერ მოიძებნა");
    if (!OPEN.includes(p.status)) throw new PurchaseError("მიღებული შესყიდვა ვერ წაიშლება. ჯერ გააუქმეთ მიღება.");
    if (p._count.payments) throw new PurchaseError("შესყიდვას აქვს გადახდები. ჯერ წაშალეთ ისინი.");
    await tx.purchase.delete({ where: { id } });
  });
}

/**
 * Counts the batch in: each line's landed unit cost is fixed, stock goes up
 * and the product's moving average cost absorbs the new units.
 */
export async function receivePurchase(id: string, received: Record<string, number>, receivedAt: Date) {
  const weightOf = await unitWeights();
  await prisma.$transaction(async (tx) => {
    const p = await loadOpen(tx, id);
    if (!OPEN.includes(p.status)) throw new PurchaseError("შესყიდვა უკვე მიღებულია");

    const counted = p.lines.map((l) => received[l.id] ?? l.quantity);
    if (!counted.some((n) => n > 0)) throw new PurchaseError("არცერთი ერთეული არ მიღებულა");
    const alloc = allocate(
      p.lines.map((l, i) => ({ ...l, unitWeightKg: weightOf(l.productId), receivedQuantity: counted[i] })),
      p.costs,
    );

    for (const [i, line] of p.lines.entries()) {
      const qty = counted[i];
      const landed = alloc[i].landedUnitCost;
      await tx.purchaseLine.update({
        where: { id: line.id },
        data: { receivedQuantity: qty, landedUnitCost: landed },
      });
      if (!qty || landed == null) continue;

      const stock = await tx.stock.findUnique({ where: { productId: line.productId } });
      const averageCost = averageAfterReceipt(stock?.averageCost ?? null, stock?.quantityOnHand ?? 0, landed, qty);
      await tx.stock.upsert({
        where: { productId: line.productId },
        create: {
          productId: line.productId, productTitle: line.productTitle,
          quantityOnHand: qty, quantity: qty, quantityReserved: 0,
          averageCost, lastPurchasePrice: landed,
        },
        update: {
          quantityOnHand: { increment: qty }, quantity: { increment: qty },
          averageCost, lastPurchasePrice: landed,
        },
      });
      await tx.stockMovement.create({
        data: {
          productId: line.productId, productTitle: line.productTitle,
          quantity: qty, type: StockMovementType.PURCHASE, purchaseId: id,
          unitCost: landed, totalCost: Math.round(landed * qty * 100) / 100,
          notes: `შესყიდვა${p.supplier ? ` (${p.supplier})` : ""}: მიღებულია ${qty}/${line.quantity}`,
          createdAt: receivedAt,
        },
      });
    }

    const updated = await tx.purchase.updateMany({
      where: { id, status: p.status },
      data: { status: PurchaseStatus.RECEIVED, receivedAt },
    });
    if (!updated.count) throw new PurchaseError("შესყიდვა შეიცვალა. განაახლეთ გვერდი.");
  });
}

/**
 * Takes a received batch back out (to fix a cost or count, then receive again).
 * Only possible while its units are still on the shelf and not reserved.
 */
export async function undoReceive(id: string) {
  await prisma.$transaction(async (tx) => {
    const p = await loadOpen(tx, id);
    if (p.status !== PurchaseStatus.RECEIVED) throw new PurchaseError("შესყიდვა მიღებული არ არის");

    for (const line of p.lines) {
      const qty = line.receivedQuantity ?? 0;
      if (!qty || line.landedUnitCost == null) continue;
      const stock = await tx.stock.findUnique({ where: { productId: line.productId } });
      if (!stock) throw new PurchaseError(`${line.productTitle}: მარაგი ვერ მოიძებნა`);
      const averageCost = averageAfterRemoval(stock.averageCost, stock.quantityOnHand, line.landedUnitCost, qty);
      // Guarded in SQL: a confirmation running at the same time can't be left short.
      const ok = await tx.$executeRaw`
        UPDATE "Stock"
        SET "quantityOnHand" = "quantityOnHand" - ${qty},
            "quantity" = "quantity" - ${qty},
            "averageCost" = ${averageCost},
            "updatedAt" = NOW()
        WHERE "productId" = ${line.productId}
          AND "quantityOnHand" - "quantityReserved" >= ${qty}`;
      if (!ok) {
        const free = stock.quantityOnHand - stock.quantityReserved;
        throw new PurchaseError(
          `${line.productTitle}: ${qty} ერთეულიდან თავისუფალია მხოლოდ ${free} (დანარჩენი გაყიდულია ან დაჯავშნილი). მიღების გაუქმება შეუძლებელია.`,
        );
      }
    }

    await tx.stockMovement.deleteMany({ where: { purchaseId: id } });
    await tx.purchaseLine.updateMany({ where: { purchaseId: id }, data: { receivedQuantity: null, landedUnitCost: null } });
    await tx.purchase.update({ where: { id }, data: { status: PurchaseStatus.IN_TRANSIT, receivedAt: null } });
  });
}

// ── Money ──

/**
 * Records money paid for the batch. From the company account it is a bank
 * OUT; paid by the founder personally it becomes a debt to the founder.
 * Stock is an asset, so this is not an expense: it reaches profit as cost of
 * goods when the units sell.
 */
export async function addPayment(
  purchaseId: string,
  input: { amount: number; payer: Payer; paidAt: Date; note: string | null },
) {
  await prisma.$transaction(async (tx) => {
    const p = await tx.purchase.findUnique({ where: { id: purchaseId }, select: { supplier: true } });
    if (!p) throw new PurchaseError("შესყიდვა ვერ მოიძებნა");
    const label = `შესყიდვა${p.supplier ? `: ${p.supplier}` : ""}${input.note ? ` — ${input.note}` : ""}`;
    const payment = await tx.purchasePayment.create({ data: { purchaseId, ...input } });
    if (input.payer === Payer.COMPANY) {
      await tx.bankTransaction.create({
        data: {
          amount: input.amount, type: BankTransactionType.OUT,
          purchasePaymentId: payment.id, note: label, createdAt: input.paidAt,
        },
      });
    } else {
      await tx.founderLoanTransaction.create({
        data: {
          amount: input.amount, type: FounderLoanType.COMPANY_OWES_FOUNDER,
          purchasePaymentId: payment.id, note: label, createdAt: input.paidAt,
        },
      });
    }
  });
}

/** Removes a payment and its bank / founder-loan record (cascade). */
export async function deletePayment(paymentId: string) {
  await prisma.purchasePayment.delete({ where: { id: paymentId } });
}
