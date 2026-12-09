import { prisma } from "@/lib/prisma";
import { StockRepository } from "@/repositories/stock.repository";
import { StockAlert } from "@/types/stock.types";
import { $Enums, Prisma, StockMovementType } from "@prisma-client";

type TransactionClient = Prisma.TransactionClient;

export class StockManagerService {
  constructor(private stockRepo: StockRepository) {}

  // Stock policy: a product is "tracked" once it has a Stock row (created by the
  // first purchase/adjustment). Untracked products skip all stock bookkeeping
  // instead of blocking orders.

  private async findMovement(
    client: TransactionClient,
    orderId: string,
    type: StockMovementType
  ) {
    return client.stockMovement.findUnique({
      where: { orderId_type: { orderId, type } },
    });
  }

  /** Reservation still holding stock for this order (made and not released). */
  private async activeReservation(client: TransactionClient, orderId: string) {
    const reservation = await this.findMovement(
      client,
      orderId,
      StockMovementType.RESERVATION
    );
    if (!reservation) return null;
    const release = await this.findMovement(
      client,
      orderId,
      StockMovementType.RESERVATION_RELEASE
    );
    return release ? null : reservation;
  }

  /**
   * Reserve stock when an order is confirmed.
   * Returns false for untracked products. Throws when tracked stock is insufficient.
   */
  async reserveStock(
    productId: string,
    productTitle: string,
    quantity: number,
    orderId: string,
    tx?: TransactionClient
  ): Promise<boolean> {
    const executeReservation = async (client: TransactionClient) => {
      if (await this.findMovement(client, orderId, StockMovementType.RESERVATION)) {
        return true; // already reserved
      }

      // Atomic check-and-reserve: concurrent confirmations cannot oversell.
      const reserved = await client.$executeRaw`
        UPDATE "Stock"
        SET "quantityReserved" = "quantityReserved" + ${quantity}, "updatedAt" = NOW()
        WHERE "productId" = ${productId}
          AND "quantityOnHand" - "quantityReserved" >= ${quantity}`;

      if (!reserved) {
        const stock = await client.stock.findUnique({ where: { productId } });
        if (!stock) return false; // untracked product
        const available = stock.quantityOnHand - stock.quantityReserved;
        throw new Error(
          `არასაკმარისი მარაგი (${productTitle}). ხელმისაწვდომია: ${available}, საჭიროა: ${quantity}`
        );
      }

      await client.stockMovement.create({
        data: {
          productId,
          productTitle,
          quantity: -quantity,
          type: StockMovementType.RESERVATION,
          isReservation: true,
          orderId,
          notes: "Stock reserved for order",
        },
      });
      return true;
    };

    return tx
      ? executeReservation(tx)
      : prisma.$transaction(executeReservation);
  }

  /**
   * Ship stock (convert reservation to sale). Idempotent per order.
   */
  async shipStock(
    productId: string,
    productTitle: string,
    quantity: number,
    orderId: string,
    tx?: TransactionClient
  ): Promise<void> {
    const executeShipment = async (client: TransactionClient) => {
      if (await this.findMovement(client, orderId, StockMovementType.SALE)) return;

      const stock = await client.stock.findUnique({ where: { productId } });
      if (!stock) return; // untracked product

      // Only release what was actually reserved (orders confirmed before
      // reservations existed for leads have none).
      const reservation = await this.activeReservation(client, orderId);
      const reservedQty = reservation ? Math.abs(reservation.quantity) : 0;

      await client.stockMovement.create({
        data: {
          productId,
          productTitle,
          quantity: -quantity,
          type: StockMovementType.SALE,
          isReservation: false,
          orderId,
          notes: "Stock shipped to customer",
          unitCost: stock.averageCost,
          totalCost:
            stock.averageCost != null ? stock.averageCost * quantity : null,
        },
      });

      if (reservation) {
        await client.stockMovement.create({
          data: {
            productId,
            productTitle,
            quantity: reservedQty,
            type: StockMovementType.RESERVATION_RELEASE,
            isReservation: true,
            orderId,
            notes: "Reservation consumed by shipment",
          },
        });
      }

      await client.stock.update({
        where: { productId },
        data: {
          quantityOnHand: { decrement: quantity },
          quantityReserved: { decrement: reservedQty },
          quantity: { decrement: quantity }, // Backward compatibility
        },
      });
    };

    if (tx) {
      await executeShipment(tx);
    } else {
      await prisma.$transaction(executeShipment);
    }
  }

  /**
   * Process return: puts back exactly what was shipped. Idempotent per order;
   * no-op if the order never shipped from tracked stock.
   */
  async processReturn(
    productId: string,
    productTitle: string,
    orderId: string,
    tx?: TransactionClient
  ): Promise<void> {
    const executeReturn = async (client: TransactionClient) => {
      if (await this.findMovement(client, orderId, StockMovementType.RETURN)) return;

      const sale = await this.findMovement(client, orderId, StockMovementType.SALE);
      if (!sale) return;
      const quantity = Math.abs(sale.quantity);

      await client.stockMovement.create({
        data: {
          productId: sale.productId,
          productTitle,
          quantity,
          type: StockMovementType.RETURN,
          orderId,
          notes: "Customer return",
        },
      });

      await client.stock.update({
        where: { productId: sale.productId },
        data: {
          quantityOnHand: { increment: quantity },
          quantity: { increment: quantity },
        },
      });
    };

    if (tx) {
      await executeReturn(tx);
    } else {
      await prisma.$transaction(executeReturn);
    }
  }

  /**
   * Release an order's reservation (e.g. order cancelled). No-op if none is held.
   */
  async cancelReservation(
    orderId: string,
    tx?: TransactionClient
  ): Promise<void> {
    const executeCancellation = async (client: TransactionClient) => {
      const reservation = await this.activeReservation(client, orderId);
      if (!reservation) return;
      const quantity = Math.abs(reservation.quantity);

      await client.stockMovement.create({
        data: {
          productId: reservation.productId,
          productTitle: reservation.productTitle,
          quantity,
          type: StockMovementType.RESERVATION_RELEASE,
          isReservation: true,
          orderId,
          notes: "Reservation cancelled",
        },
      });

      await client.stock.update({
        where: { productId: reservation.productId },
        data: { quantityReserved: { decrement: quantity } },
      });
    };

    if (tx) {
      await executeCancellation(tx);
    } else {
      await prisma.$transaction(executeCancellation);
    }
  }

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
        type: StockMovementType.SALE,
        createdAt: { gte: thirtyDaysAgo },
      },
    });

    const totalSold = movements.reduce(
      (sum, m) => sum + Math.abs(m.quantity),
      0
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
