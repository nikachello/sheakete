import { prisma } from "@/lib/prisma";
import { Stock, StockMovement } from "@prisma-client";
import { availableUnits } from "@/lib/stock";

export class StockRepository {
  async findByProductId(productId: string): Promise<Stock | null> {
    return prisma.stock.findUnique({
      where: { productId },
    });
  }

  async getAvailableQuantity(productId: string): Promise<number> {
    const stock = await this.findByProductId(productId);
    if (!stock) return 0;
    return availableUnits(stock);
  }

  async findLowStock(threshold: number = 10): Promise<Stock[]> {
    return prisma.stock.findMany({
      where: {
        OR: [
          {
            quantityOnHand: { lte: threshold },
          },
        ],
      },
      orderBy: { quantityOnHand: "asc" },
    });
  }

  async findMovementsForProduct(
    productId: string,
    limit: number = 30
  ): Promise<StockMovement[]> {
    return prisma.stockMovement.findMany({
      where: { productId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }
}
