import { prisma } from "@/lib/prisma";
import { StockRepository } from "@/repositories/stock.repository";
import { StockAlert } from "@/types/stock.types";
import { $Enums, Prisma, StockMovementType } from "@prisma-client";

type TransactionClient = Prisma.TransactionClient;

export class StockManagerService {
  constructor(private stockRepo: StockRepository) {}


  // Order-driven stock movements (reserve / ship / return / release) live in
  // src/services/orders/order-engine.ts (syncOrderStock). This service keeps
  // purchases, adjustments and stock analytics.

  /**
   * Get low stock alerts with context
   */
  async getLowStockAlerts(): Promise<StockAlert[]> {
    const stocks = await this.stockRepo.findLowStock();

    const alerts = await Promise.all(
      stocks.map(async (stock) => {
        const velocity = await this.calculateSalesVelocity(stock.productId);
        const available =
          (stock.quantityOnHand || 0) - (stock.quantityReserved || 0);
        const daysUntilStockout =
          velocity > 0 ? available / velocity : Infinity;

        return {
          productId: stock.productId,
          productTitle: stock.productTitle,
          quantityOnHand: stock.quantityOnHand || 0,
          quantityReserved: stock.quantityReserved || 0,
          quantityAvailable: available,
          reorderPoint: stock.reorderPoint,
          dailySalesVelocity: velocity,
          daysUntilStockout,
          severity:
            daysUntilStockout < 1
              ? ("CRITICAL" as const)
              : daysUntilStockout < 3
                ? ("WARNING" as const)
                : ("INFO" as const),
        };
      })
    );

    return alerts.sort((a, b) => a.daysUntilStockout - b.daysUntilStockout);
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
