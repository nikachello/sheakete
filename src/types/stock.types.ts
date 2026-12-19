export interface StockAlert {
  productId: string;
  productTitle: string;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  reorderPoint: number | null;
  dailySalesVelocity: number;
  daysUntilStockout: number;
  /** Days a new purchase takes to arrive (setting). */
  restockLeadDays: number;
  severity: "CRITICAL" | "WARNING" | "INFO";
}
