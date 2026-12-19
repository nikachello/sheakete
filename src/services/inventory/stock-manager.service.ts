import { prisma } from "@/lib/prisma";
import { StockRepository } from "@/repositories/stock.repository";
import { StockAlert } from "@/types/stock.types";
import { $Enums, OrderStatus, Prisma, StockMovementType } from "@prisma-client";
import { availableUnits, daysUntilStockout, stockSeverity } from "@/lib/stock";
import { getSettings } from "@/services/settings/settings.service";

/** At or below this many units on the shelf a product is always listed. */
const LOW_STOCK_UNITS = 10;

type TransactionClient = Prisma.TransactionClient;

export class StockManagerService {
  constructor(private stockRepo: StockRepository) {}


  // Order-driven stock movements (reserve / ship / return / release) live in
  // src/services/orders/order-engine.ts (syncOrderStock). This service keeps
  // purchases, adjustments and stock analytics.

  /**
   * Products that will run out before a new purchase could arrive, plus any
   * with 10 or fewer units on the shelf. Most urgent first.
   */
  async getLowStockAlerts(): Promise<StockAlert[]> {
    const [stocks, { restockLeadDays }] = await Promise.all([
      prisma.stock.findMany(),
      getSettings(),
    ]);

    const alerts = await Promise.all(
      stocks.map(async (stock) => {
        const velocity = await this.calculateSalesVelocity(stock.productId);
        const available = availableUnits(stock);
        const daysLeft = daysUntilStockout(available, velocity);

        return {
          productId: stock.productId,
          productTitle: stock.productTitle,
          quantityOnHand: stock.quantityOnHand || 0,
          quantityReserved: Math.max(0, stock.quantityReserved || 0),
          quantityAvailable: available,
          reorderPoint: stock.reorderPoint,
          dailySalesVelocity: velocity,
          daysUntilStockout: daysLeft,
          restockLeadDays,
          severity: stockSeverity(available, daysLeft, restockLeadDays),
        };
      })
    );

    return alerts
      .filter((a) => a.severity !== "INFO" || a.quantityOnHand <= LOW_STOCK_UNITS)
      .sort((a, b) => a.daysUntilStockout - b.daysUntilStockout);
  }

  /**
   * Set every product's reserved count to what its confirmed orders actually
   * hold. Repairs a counter that drifted (e.g. orders confirmed before the
   * product's stock was tracked). Returns the products that changed.
   */
  async recountReservations(): Promise<{ productTitle: string; from: number; to: number }[]> {
    return prisma.$transaction(async (tx) => {
      const [stocks, held] = await Promise.all([
        tx.stock.findMany(),
        tx.order.groupBy({
          by: ["productId"],
          where: { status: OrderStatus.CONFIRMED, productId: { not: null } },
          _sum: { quantity: true },
        }),
      ]);
      const heldBy = new Map(held.map((h) => [h.productId!, h._sum.quantity ?? 0]));
      const changed: { productTitle: string; from: number; to: number }[] = [];
      for (const stock of stocks) {
        const to = heldBy.get(stock.productId) ?? 0;
        if (stock.quantityReserved === to) continue;
        await tx.stock.update({ where: { productId: stock.productId }, data: { quantityReserved: to } });
        await tx.stockMovement.create({
          data: {
            productId: stock.productId,
            productTitle: stock.productTitle,
            quantity: 0,
            type: StockMovementType.ADJUSTMENT,
            isReservation: true,
            notes: `რეზერვი გადაითვალა: ${stock.quantityReserved} → ${to}`,
          },
        });
        changed.push({ productTitle: stock.productTitle, from: stock.quantityReserved, to });
      }
      return changed;
    });
  }

  /**
   * Calculate daily sales velocity
   */
  private async calculateSalesVelocity(productId: string): Promise<number> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const movements = await prisma.stockMovement.findMany({
      where: {
        productId,
        type: { in: [StockMovementType.SALE, StockMovementType.RETURN] },
        createdAt: { gte: thirtyDaysAgo },
      },
    });

    // Net units sold: SALE rows are negative (stock out), RETURN rows positive
    // (refused / partial / returned parcels coming back).
    const totalSold = Math.max(
      0,
      -movements.reduce((sum, m) => sum + m.quantity, 0)
    );

    return totalSold / 30; // Units per day
  }

  /**
   * Add stock (purchase or manual adjustment)
   */
  async addStock(
    params: {
      productId: string;
      productTitle: string;
      quantity: number;
      type:
        | typeof $Enums.StockMovementType.PURCHASE
        | typeof $Enums.StockMovementType.ADJUSTMENT;
      unitCost?: number;
      notes?: string;
    },
    tx?: TransactionClient
  ): Promise<void> {
    const executeAddStock = async (client: TransactionClient) => {
      // PURCHASE must be positive, ADJUSTMENT can be negative
      if (params.type === StockMovementType.PURCHASE && params.quantity <= 0) {
        throw new Error("შესყიდვის რაოდენობა უნდა იყოს დადებითი");
      }

      if (
        params.type === StockMovementType.ADJUSTMENT &&
        params.quantity === 0
      ) {
        throw new Error("კორექციის რაოდენობა არ შეიძლება იყოს 0");
      }

      const existingStock = await client.stock.findUnique({
        where: { productId: params.productId },
      });

      // ---- COST CALCULATION (only for PURCHASE) ----
      let averageCost = existingStock?.averageCost ?? null;

      if (
        params.type === StockMovementType.PURCHASE &&
        params.unitCost != null
      ) {
        const currentQty = existingStock?.quantityOnHand ?? 0;
        const currentValue = (averageCost ?? 0) * currentQty;

        const incomingValue = params.unitCost * params.quantity;
        const newQty = currentQty + params.quantity;

        averageCost =
          newQty > 0
            ? (currentValue + incomingValue) / newQty
            : params.unitCost;
      }

      // ---- PREVENT NEGATIVE STOCK for ADJUSTMENTS ----
      if (params.type === StockMovementType.ADJUSTMENT && params.quantity < 0) {
        const currentQty = existingStock?.quantityOnHand ?? 0;
        if (currentQty + params.quantity < 0) {
          throw new Error(
            `არასაკმარისი მარაგი. ხელმისაწვდომია: ${currentQty}, ცდილობთ გამოაკლოთ: ${Math.abs(params.quantity)}`
          );
        }
      }

      // ---- CREATE MOVEMENT ----
      await client.stockMovement.create({
        data: {
          productId: params.productId,
          productTitle: params.productTitle,
          quantity: params.quantity,
          type: params.type,
          notes: params.notes,
          unitCost: params.unitCost,
          totalCost:
            params.unitCost != null ? params.unitCost * params.quantity : null,
        },
      });

      // ---- UPSERT STOCK ----
      await client.stock.upsert({
        where: { productId: params.productId },
        create: {
          productId: params.productId,
          productTitle: params.productTitle,
          quantityOnHand: Math.max(0, params.quantity), // Ensure non-negative
          quantityReserved: 0,
          quantity: Math.max(0, params.quantity), // backward compatibility
          averageCost,
          lastPurchasePrice:
            params.type === StockMovementType.PURCHASE ? params.unitCost : null,
        },
        update: {
          productTitle: params.productTitle,
          quantityOnHand: { increment: params.quantity }, // Works for both + and -
          quantity: { increment: params.quantity },
          averageCost,
          lastPurchasePrice:
            params.type === StockMovementType.PURCHASE
              ? params.unitCost
              : undefined,
        },
      });
    };

    if (tx) {
      await executeAddStock(tx);
    } else {
      await prisma.$transaction(executeAddStock);
    }
  }
}

// Export singleton
export const stockManager = new StockManagerService(new StockRepository());
